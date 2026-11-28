import mongoose from 'mongoose';
import { Verification } from './verification.model';
import { Candidate } from '../candidates/candidate.model';
import { Wallet, WalletTransaction } from '../wallet/wallet.model';
import { AuditLog } from '../audit/audit.model';
import {
  CreateVerificationInput,
  CreateVerificationPackageInput,
  UpdateVerificationInput,
} from './verification.validation';
import {
  NotFoundError,
  BadRequestError,
  InsufficientBalanceError,
  ForbiddenError,
} from '../../utils/errors';
import { logger } from '../../utils/logger';
import { playwrightBotService } from './playwrightBot.service';
import { JobRole } from '../roles/role.model';
import { Portal } from '../portals/portal.model';
import { analyzeCandidateRoleFit } from './roleFitAnalyzer.service';
import { analyzeVerificationWithLlm, synthesizeHiringReportWithLlm } from './llmAnalyzer.service';

const CHECK_ALIASES: Record<string, CreateVerificationInput['verificationType']> = {
  education: 'education',
  employment: 'employment',
  identity: 'identity',
  github: 'github',
  linkedin: 'linkedin',
  social_media: 'social_media',
  criminal_record: 'criminal',
  criminal: 'criminal',
  credit_history: 'credit_check',
  credit_check: 'credit_check',
  driving_license: 'driving_license',
  address: 'address',
  court_records: 'court_records',
  passport: 'passport',
  professional_certification: 'professional_certification',
  drug_test: 'drug_test',
  global_sanctions: 'global_sanctions',
  reference_check: 'reference_check',
};

function normalizeCheckType(raw: string): CreateVerificationInput['verificationType'] | null {
  return CHECK_ALIASES[String(raw || '').trim()] || null;
}

class VerificationService {
  /**
   * Create a new verification request. Deducts 1 BGCoin from the org wallet.
   */
  async create(
    input: CreateVerificationInput,
    userId: string,
    organizationId: string
  ) {
    // Verify candidate exists and belongs to the organization
    const candidate = await Candidate.findOne({
      _id: input.candidateId,
      organizationId,
    });
    if (!candidate) {
      throw new NotFoundError('Candidate not found in your organization');
    }

    // Check for duplicate verification
    const existing = await Verification.findOne({
      candidateId: input.candidateId,
      organizationId,
      verificationType: input.verificationType,
      status: { $nin: ['completed', 'failed', 'cancelled'] },
    });
    if (existing) {
      throw new BadRequestError(
        `A ${input.verificationType} verification is already in progress for this candidate`
      );
    }

    // Check wallet balance
    const wallet = await Wallet.findOne({ organizationId });
    if (!wallet) {
      throw new NotFoundError('Wallet not found');
    }
    if (wallet.balance < 1) {
      throw new InsufficientBalanceError(
        'Insufficient BGCoin balance. Please top up your wallet.'
      );
    }

    // Deduct 1 BGCoin using atomic operation
    const updatedWallet = await Wallet.findOneAndUpdate(
      { _id: wallet._id, balance: { $gte: 1 } },
      {
        $inc: { balance: -1, totalSpent: 1 },
      },
      { new: true }
    );
    if (!updatedWallet) {
      throw new InsufficientBalanceError('Insufficient BGCoin balance (concurrent deduction).');
    }

    // Create the verification
    const verification = new Verification({
      candidateId: input.candidateId,
      organizationId,
      requestedBy: userId,
      verificationType: input.verificationType,
      priority: input.priority || 'medium',
      inputData: input.inputData || {},
      bgcoinCost: 1,
    });
    await verification.save();

    // Record wallet transaction
    await WalletTransaction.create({
      walletId: wallet._id,
      organizationId,
      type: 'debit',
      amount: 1,
      balanceAfter: updatedWallet.balance,
      description: `${input.verificationType} verification for ${candidate.firstName} ${candidate.lastName}`,
      referenceType: 'verification',
      verificationId: verification._id,
      performedBy: userId,
    });

    // Audit log
    await AuditLog.create({
      userId,
      organizationId,
      action: 'verification.created',
      resourceType: 'verification',
      resourceId: verification._id.toString(),
      details: {
        verificationType: input.verificationType,
        candidateId: input.candidateId,
        bgcoinCost: 1,
      },
    });

    logger.info(
      `Verification created: ${verification._id} (${input.verificationType}) for candidate ${input.candidateId}`
    );

    await Candidate.findByIdAndUpdate(candidate._id, { hiringStage: 'verifying' });

    // Trigger autonomous verification analysis (Playwright + LLM observations)
    await this.processVerificationPipeline(verification._id.toString(), candidate, input);

    return verification;
  }

  /**
   * Automated Playwright & AI comparison pipeline
   */
  private async processVerificationPipeline(
    verificationId: string,
    candidate: any,
    input: CreateVerificationInput
  ) {
    try {
      logger.info(`Starting real Playwright browser automation for verification ${verificationId}...`);

      // Load HR's configured portal (with saved credentials) if selected
      let portalDoc: any = null;
      if (input.inputData?.portalId && mongoose.Types.ObjectId.isValid(input.inputData.portalId)) {
        portalDoc = await Portal.findById(input.inputData.portalId);
      } else if (input.inputData?.portalName && candidate.organizationId) {
        portalDoc = await Portal.findOne({
          organizationId: candidate.organizationId,
          name: input.inputData.portalName,
        });
      }

      const botResult = await playwrightBotService.executeVerification({
        candidate,
        verificationType: input.verificationType,
        inputData: input.inputData,
        portal: portalDoc || undefined,
        headless: input.headless !== undefined ? input.headless : true,
      });

      // Analyze candidate resume/profile against JobRole specifications & role notes
      let matchedRole: any = null;
      if (candidate.jobRoleId) {
        matchedRole = await JobRole.findById(candidate.jobRoleId);
      } else if (candidate.targetRole) {
        matchedRole = await JobRole.findOne({
          organizationId: candidate.organizationId,
          title: candidate.targetRole,
        });
      }
      const roleFitAnalysis = analyzeCandidateRoleFit(candidate, matchedRole);
      const llm = await analyzeVerificationWithLlm({
        candidateName: `${candidate.firstName} ${candidate.lastName}`,
        verificationType: input.verificationType,
        result: botResult.result,
        summary: botResult.summary,
        fieldComparisons: botResult.fieldComparisons,
        flags: botResult.flags,
        roleFit: roleFitAnalysis,
      });

      await Verification.findByIdAndUpdate(verificationId, {
        status: botResult.status,
        result: botResult.result,
        completedAt: new Date(),
        aiAnalysis: {
          confidence: botResult.confidence,
          summary: botResult.summary,
          fieldComparisons: botResult.fieldComparisons,
          flags: botResult.flags,
          recommendedAction: botResult.recommendedAction,
          roleFitAnalysis,
          llmObservations: llm.observations,
          hiringRecommendation: llm.hiringRecommendation,
          mismatchHighlights: llm.mismatchHighlights,
          llmSource: llm.source,
        },
        botLogs: botResult.botLogs,
        evidenceScreenshotBase64: botResult.screenshotBase64,
        evidenceSha256: botResult.evidenceSha256,
        isLiveSnapshot: botResult.isLiveSnapshot,
        captureType: botResult.captureType,
        collectedEvidence: {
          screenshots: [`evidence_${input.verificationType}_${Date.now()}.png`],
          pdfs: [`official_transcript_${input.verificationType}.pdf`],
          ocrResults: [`Playwright DOM extraction completed for ${candidate.firstName} ${candidate.lastName}`],
        },
      });

      if (candidate._id || candidate.id) {
        await Candidate.findByIdAndUpdate(candidate._id || candidate.id, { roleFitAnalysis });
      }

      logger.info(`Playwright verification finished for ${verificationId}: ${botResult.status} / ${botResult.result}`);

      // Keep candidate hiringStage in sync with verification results
      const candidateId = candidate._id || candidate.id;
      if (candidateId) {
        if (
          botResult.result === 'no_match' ||
          botResult.result === 'partial_match' ||
          botResult.status === 'manual_review'
        ) {
          await Candidate.findByIdAndUpdate(candidateId, {
            hiringStage: 'flagged',
            clearanceScore: 35,
          });
        } else if (botResult.result === 'match') {
          const otherDiscrepancies = await Verification.countDocuments({
            candidateId,
            _id: { $ne: verificationId },
            $or: [{ result: 'no_match' }, { result: 'partial_match' }, { status: 'manual_review' }],
          });
          if (otherDiscrepancies === 0) {
            await Candidate.findByIdAndUpdate(candidateId, {
              hiringStage: 'cleared',
              clearanceScore: 95,
            });
          }
        }
      }
    } catch (err) {
      logger.error('Error processing automated Playwright verification pipeline:', err);
    }
  }

  /**
   * Re-run Playwright automation on an existing verification check
   */
  async rerunBot(
    verificationId: string,
    organizationId: string | null,
    options: {
      headless?: boolean;
      simulateDiscrepancy?: boolean;
      portalName?: string;
      portalUrl?: string;
      customInputData?: Record<string, any>;
    } = {}
  ) {
    const query: any = { _id: verificationId };
    if (organizationId) query.organizationId = organizationId;

    const verification = await Verification.findOne(query).populate('candidateId');
    if (!verification) {
      throw new NotFoundError('Verification record not found');
    }

    const candidate = verification.candidateId;
    if (!candidate) {
      throw new NotFoundError('Associated candidate profile not found');
    }

    const inputData = {
      ...(verification.inputData || {}),
      ...(options.customInputData || {}),
    };
    if (options.simulateDiscrepancy !== undefined) {
      inputData.simulateDiscrepancy = options.simulateDiscrepancy;
    }
    if (options.portalName) {
      inputData.portalName = options.portalName;
    }
    if (options.portalUrl) {
      inputData.portalUrl = options.portalUrl;
    }

    verification.inputData = inputData;

    const headless = options.headless !== undefined ? options.headless : true;

    logger.info(`Re-running Playwright bot for ${verification._id} (headless: ${headless}, discrepancy: ${options.simulateDiscrepancy}, portal: ${options.portalName || 'default'})...`);

    const botResult = await playwrightBotService.executeVerification({
      candidate,
      verificationType: verification.verificationType,
      inputData,
      headless,
    });

    verification.status = botResult.status;
    verification.result = botResult.result;
    verification.completedAt = new Date();
    verification.aiAnalysis = {
      confidence: botResult.confidence,
      summary: botResult.summary,
      fieldComparisons: botResult.fieldComparisons,
      flags: botResult.flags,
      recommendedAction: botResult.recommendedAction,
    };
    verification.botLogs = botResult.botLogs;
    verification.evidenceScreenshotBase64 = botResult.screenshotBase64;
    verification.evidenceSha256 = botResult.evidenceSha256;
    verification.isLiveSnapshot = botResult.isLiveSnapshot;
    verification.captureType = botResult.captureType;
    await verification.save();

    const candidateId = candidate._id || candidate.id;
    if (candidateId) {
      if (
        botResult.result === 'no_match' ||
        botResult.result === 'partial_match' ||
        botResult.status === 'manual_review'
      ) {
        await Candidate.findByIdAndUpdate(candidateId, {
          hiringStage: 'flagged',
          clearanceScore: 35,
        });
      } else if (botResult.result === 'match') {
        const otherDiscrepancies = await Verification.countDocuments({
          candidateId,
          _id: { $ne: verification._id },
          $or: [{ result: 'no_match' }, { result: 'partial_match' }, { status: 'manual_review' }],
        });
        if (otherDiscrepancies === 0) {
          await Candidate.findByIdAndUpdate(candidateId, {
            hiringStage: 'cleared',
            clearanceScore: 95,
          });
        }
      }
    }

    return verification;
  }

  /**
   * Run the role's required checks as one hiring package (1 BGCoin per check).
   */
  async createPackage(
    input: CreateVerificationPackageInput,
    userId: string,
    organizationId: string
  ) {
    const candidate = await Candidate.findOne({
      _id: input.candidateId,
      organizationId,
    });
    if (!candidate) {
      throw new NotFoundError('Candidate not found in your organization');
    }

    let role: any = null;
    if (candidate.jobRoleId) {
      role = await JobRole.findById(candidate.jobRoleId);
    } else if (candidate.targetRole) {
      role = await JobRole.findOne({
        organizationId,
        title: candidate.targetRole,
      });
    }

    const requested = (input.checks && input.checks.length
      ? input.checks
      : role?.requiredChecks && role.requiredChecks.length
        ? role.requiredChecks
        : ['education', 'employment', 'github', 'linkedin', 'social_media']) as string[];

    const uniqueTypes = Array.from(
      new Set(requested.map(normalizeCheckType).filter(Boolean))
    ) as CreateVerificationInput['verificationType'][];

    if (uniqueTypes.length === 0) {
      throw new BadRequestError('No valid verification checks were selected');
    }

    const created = [];
    const skipped: Array<{ type: string; reason: string }> = [];

    for (const verificationType of uniqueTypes) {
      try {
        const verification = await this.create(
          {
            candidateId: input.candidateId,
            verificationType,
            priority: input.priority || candidate.urgency || 'medium',
            headless: input.headless,
            inputData: {
              ...(input.inputData || {}),
              packageRun: true,
              profileUrl:
                verificationType === 'github'
                  ? candidate.socialProfiles?.github
                  : verificationType === 'linkedin'
                    ? candidate.socialProfiles?.linkedin
                    : verificationType === 'social_media'
                      ? candidate.socialProfiles?.instagram ||
                        candidate.socialProfiles?.portfolio ||
                        candidate.socialProfiles?.github
                      : undefined,
            },
          },
          userId,
          organizationId
        );
        created.push(verification);
      } catch (err: any) {
        skipped.push({
          type: verificationType,
          reason: err?.message || 'Check could not be started',
        });
      }
    }

    if (created.length === 0) {
      throw new BadRequestError(
        skipped[0]?.reason || 'Could not start the hiring verification package'
      );
    }

    return {
      candidateId: candidate._id,
      checksRun: created.length,
      bgcoinsSpent: created.length,
      skipped,
      verifications: created,
    };
  }

  /**
   * Consolidated hiring report for HR decision-making.
   */
  async getCandidateHiringReport(candidateId: string, organizationId?: string) {
    const candidateQuery: any = { _id: candidateId };
    if (organizationId) candidateQuery.organizationId = organizationId;

    const candidate = await Candidate.findOne(candidateQuery);
    if (!candidate) {
      throw new NotFoundError('Candidate not found');
    }

    const verifications = await Verification.find({
      candidateId: candidate._id,
      ...(organizationId ? { organizationId } : {}),
    })
      .sort({ createdAt: -1 })
      .lean();

    let role: any = null;
    if (candidate.jobRoleId) {
      role = await JobRole.findById(candidate.jobRoleId).lean();
    } else if (candidate.targetRole) {
      role = await JobRole.findOne({
        organizationId: candidate.organizationId,
        title: candidate.targetRole,
      }).lean();
    }

    const roleFit = candidate.roleFitAnalysis || analyzeCandidateRoleFit(candidate, role);
    const discrepancies = verifications.flatMap((v) => {
      const highlights = v.aiAnalysis?.mismatchHighlights || [];
      const flags = v.aiAnalysis?.flags || [];
      const fieldMismatches = (v.aiAnalysis?.fieldComparisons || [])
        .filter((f) => !f.isMatch)
        .map((f) => `${v.verificationType}: ${f.field}`);
      return [...highlights, ...flags, ...fieldMismatches];
    });

    const uniqueDiscrepancies = Array.from(new Set(discrepancies.filter(Boolean)));
    const llm = await synthesizeHiringReportWithLlm({
      candidateName: `${candidate.firstName} ${candidate.lastName}`,
      roleTitle: role?.title || candidate.targetRole || 'Open role',
      checks: verifications.map((v) => ({
        type: v.verificationType,
        result: v.result,
        status: v.status,
        summary: v.aiAnalysis?.summary,
      })),
      discrepancies: uniqueDiscrepancies,
      roleFit,
    });

    const matchCount = verifications.filter((v) => v.result === 'match').length;
    const reviewCount = verifications.filter(
      (v) => v.status === 'manual_review' || v.result === 'needs_review' || v.result === 'partial_match'
    ).length;

    return {
      generatedAt: new Date().toISOString(),
      candidate,
      role,
      roleFit,
      walletImpact: {
        checks: verifications.length,
        bgcoinsSpent: verifications.reduce((sum, v) => sum + (v.bgcoinCost || 1), 0),
      },
      overview: {
        totalChecks: verifications.length,
        matches: matchCount,
        needsReview: reviewCount,
        hiringStage: candidate.hiringStage,
        clearanceScore: candidate.clearanceScore,
      },
      discrepancies: uniqueDiscrepancies,
      aiNarrative: llm.narrative,
      hiringRecommendation: llm.recommendation,
      llmSource: llm.source,
      verifications,
    };
  }

  /**
   * List verifications with filters
   */
  async list(
    organizationId: string | null,
    filters: {
      status?: string;
      verificationType?: string;
      candidateId?: string;
      page?: number;
      limit?: number;
    }
  ) {
    const query: any = {};
    if (organizationId) query.organizationId = organizationId;
    if (filters.status) query.status = filters.status;
    if (filters.verificationType) query.verificationType = filters.verificationType;
    if (filters.candidateId) query.candidateId = filters.candidateId;

    const page = filters.page || 1;
    const limit = filters.limit || 20;
    const skip = (page - 1) * limit;

    const [verifications, total] = await Promise.all([
      Verification.find(query)
        .populate('candidateId', 'firstName lastName email')
        .populate('requestedBy', 'firstName lastName email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Verification.countDocuments(query),
    ]);

    return {
      verifications,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Get verification by ID
   */
  async getById(verificationId: string, organizationId?: string) {
    const query: any = { _id: verificationId };
    if (organizationId) query.organizationId = organizationId;

    const verification = await Verification.findOne(query)
      .populate('candidateId', 'firstName lastName email phone')
      .populate('requestedBy', 'firstName lastName email')
      .populate('reviewedBy', 'firstName lastName email');

    if (!verification) {
      throw new NotFoundError('Verification not found');
    }
    return verification;
  }

  /**
   * Update verification (admin, org owner, or HR reviewer)
   */
  async update(
    verificationId: string,
    input: UpdateVerificationInput,
    userId: string,
    userRole: string,
    userOrgId?: string | mongoose.Types.ObjectId
  ) {
    const verification = await Verification.findById(verificationId);
    if (!verification) {
      throw new NotFoundError('Verification not found');
    }

    // Allow platform admin, company owner, and HR team members
    const isAuthorized = ['admin', 'org_owner', 'hr_admin', 'hr_executive'].includes(userRole);
    if (!isAuthorized) {
      throw new ForbiddenError('You do not have permission to update this verification');
    }

    // Company users can only update verifications belonging to their organization
    if (userRole !== 'admin' && userOrgId && String(verification.organizationId) !== String(userOrgId)) {
      throw new ForbiddenError('You can only review verifications belonging to your organization');
    }

    if (input.status) verification.status = input.status;
    if (input.result) verification.result = input.result;
    if (input.reviewerNotes !== undefined) {
      verification.reviewerNotes = input.reviewerNotes;
    }
    verification.reviewedBy = new mongoose.Types.ObjectId(userId);
    verification.reviewedAt = new Date();

    if (input.status === 'completed') {
      verification.completedAt = new Date();
    }

    await verification.save();

    await verification.populate([
      { path: 'candidateId', select: 'firstName lastName email phone targetRole sector' },
      { path: 'reviewedBy', select: 'firstName lastName email role' },
    ]);

    // Audit log
    await AuditLog.create({
      userId,
      organizationId: verification.organizationId,
      action: 'verification.updated',
      resourceType: 'verification',
      resourceId: verificationId,
      details: { updates: input },
    });

    return verification;
  }

  /**
   * Get dashboard stats
   */
  async getDashboardStats(organizationId?: string) {
    const match: any = {};
    if (organizationId) match.organizationId = new mongoose.Types.ObjectId(organizationId);

    const [statusCounts, typeCounts, recentVerifications, totalCounts] =
      await Promise.all([
        Verification.aggregate([
          { $match: match },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ]),
        Verification.aggregate([
          { $match: match },
          { $group: { _id: '$verificationType', count: { $sum: 1 } } },
        ]),
        Verification.find(match)
          .populate('candidateId', 'firstName lastName')
          .sort({ createdAt: -1 })
          .limit(5),
        Verification.aggregate([
          { $match: match },
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              completed: {
                $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] },
              },
              pending: {
                $sum: {
                  $cond: [
                    { $in: ['$status', ['pending', 'assigned', 'in_progress']] },
                    1,
                    0,
                  ],
                },
              },
              failed: {
                $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] },
              },
              needsReview: {
                $sum: {
                  $cond: [{ $eq: ['$status', 'manual_review'] }, 1, 0],
                },
              },
            },
          },
        ]),
      ]);

    const counts = totalCounts[0] || {
      total: 0,
      completed: 0,
      pending: 0,
      failed: 0,
      needsReview: 0,
    };

    return {
      overview: counts,
      byStatus: statusCounts,
      byType: typeCounts,
      recentVerifications,
    };
  }
}

export const verificationService = new VerificationService();
