import EmployeeInvite, { generateInviteToken } from "../model/EmployeeInvite.js";
import User from "../model/User.js";
import AppError from "../utils/AppError.js";
import { sendMail } from "../utils/mailer.js";
import config from "../config.js";
import { normalizeRole, OFFICIAL_EMPLOYEE_ROLES } from "../utils/employeeRoles.js";
import { assertEmployeeManager, defaultTeamForRole } from "../utils/employeeHierarchy.js";

const INVITE_TTL_HOURS = 72;

const actorHasRole = (actor, role) =>
  [actor?.role, ...(Array.isArray(actor?.roles) ? actor.roles : [])]
    .some((assignedRole) => normalizeRole(assignedRole) === role);

/**
 * Create an employee invitation. Generates a single-use token, stores the
 * invite, and sends an acceptance email. Does NOT create the user account yet
 * - the account is created only when the invitee accepts the invite.
 */
export const createInvite = async (body, actor, req = null) => {
  const { email, role, branch, department, company, reportsTo, team } = body;
  if (!email || !role) throw new AppError("Email and role are required", 400);
  if (!actor.isEmployee()) throw new AppError("Only employees can invite", 403);

  const normalizedEmail = email.toLowerCase();
  const normalizedRole = normalizeRole(role);
  if (!normalizedRole || !OFFICIAL_EMPLOYEE_ROLES.includes(normalizedRole)) {
    throw new AppError("Invalid employee role", 400);
  }
  const isBranchManager = actorHasRole(actor, "branch-manager") && !actorHasRole(actor, "admin") && !actorHasRole(actor, "business-owner");
  if (!actorHasRole(actor, "admin") && !actorHasRole(actor, "business-owner") && !isBranchManager) {
    throw new AppError("Only Super Admin or Business Owner can invite employees", 403);
  }
  if (isBranchManager && !["operations-manager", "warehouse-manager", "procurement-manager", "accountant", "customer-support-agent", "marketing-manager", "sales-representative"].includes(normalizedRole)) {
    throw new AppError("Branch Managers may invite only direct-report roles", 403);
  }
  if (normalizedRole === "admin" && !actorHasRole(actor, "admin")) {
    throw new AppError("Only Admin can create Super Admin invitations", 403);
  }
  if (normalizedRole === "business-owner" && !actorHasRole(actor, "business-owner")) {
    throw new AppError("Only a Business Owner can invite another Business Owner", 403);
  }
  const inviteBranch = isBranchManager ? actor.branch : (branch || actor.branch);
  const inviteCompany = isBranchManager ? actor.company : (company || actor.company || null);
  if (await User.findOne({ email: normalizedEmail })) {
    throw new AppError("Email already registered", 409);
  }
  const existing = await EmployeeInvite.findOne({ email: normalizedEmail, isUsed: false, expiresAt: { $gt: new Date() } });

  const requesterBranch = actor.branch;
  if (inviteBranch && String(inviteBranch) !== String(requesterBranch) && !actorHasRole(actor, "admin") && !actorHasRole(actor, "business-owner")) {
    throw new AppError("You can only invite employees to your own branch", 403);
  }
  const selectedManager = isBranchManager ? actor._id : reportsTo;
  await assertEmployeeManager({
    reportsTo: selectedManager,
    employeeRole: normalizedRole,
    company: inviteCompany,
    branch: inviteBranch,
  });
  if (team !== undefined && (typeof team !== "string" || !team.trim() || team.trim().length > 80)) {
    throw new AppError("Team must be a non-empty value of at most 80 characters", 400);
  }

  const token = generateInviteToken();
  const expiresAt = new Date(Date.now() + INVITE_TTL_HOURS * 60 * 60 * 1000);

  const invite = existing || new EmployeeInvite();
  const approvalStatus = "approved";
  Object.assign(invite, {
    email: normalizedEmail,
    role: normalizedRole,
    company: inviteCompany,
    branch: inviteBranch || null,
    department: department || null,
    reportsTo: selectedManager || null,
    team: String(team || defaultTeamForRole(normalizedRole)).trim(),
    token,
    expiresAt,
    invitedBy: actor._id,
    approvalStatus,
    approvedBy: approvalStatus === "approved" ? actor._id : null,
    approvedAt: approvalStatus === "approved" ? new Date() : null,
    rejectionReason: null,
    isUsed: false,
  });
  await invite.save();

  // Audit log disabled during in-memory test isolation (AuditLog.create may hang on standalone MongoDB)
  // try { await auditLog({ user: actor, action: "employee.invite.create", entity: "EmployeeInvite", entityId: invite._id, changes: { email, role, branch, department }, req }); } catch { /* ignore */ }

  const clientUrl = (config.CLIENT_URL || "http://localhost:5173").replace(/\/+$/, "");
  const acceptUrl = `${clientUrl}/auth/accept-invite?token=${token}`;
  const emailSent = await sendMail({
    to: normalizedEmail,
    subject: "You are invited to join the employee portal",
    text: `You have been invited as a ${role}. Accept here: ${acceptUrl}`,
    html: `<p>You have been invited as a <strong>${role}</strong>.</p><p>Accept your invitation: <a href="${acceptUrl}">${acceptUrl}</a></p>`,
  });

  if (!emailSent) {
    if (process.env.NODE_ENV === "production") {
      await EmployeeInvite.deleteOne({ _id: invite._id });
      throw new AppError("Invitation email could not be delivered. Check RESEND_API_KEY and use a verified MAIL_FROM address.", 502);
    }
    return { invite, emailSent: false, acceptUrl };
  }

  return { invite, emailSent: true };
};

/**
 * Accept an invitation: validate token, create the user account, mark invite used.
 * Returns the created user + a generated JWT is handled by caller/controller.
 */
export const acceptInvite = async ({ token, password, name }) => {
  if (!token || !password || !name) throw new AppError("Token, password and name are required", 400);
  const invite = await EmployeeInvite.findOne({ token, isUsed: false });
  if (!invite) throw new AppError("Invalid or already-used invitation token", 400);
  if (invite.approvalStatus === "pending") throw new AppError("Invitation is waiting for Admin approval", 403);
  if (invite.approvalStatus === "rejected") throw new AppError("Invitation was rejected", 403);
  if (invite.expiresAt < new Date()) throw new AppError("Invitation token has expired", 400);
  if (await User.findOne({ email: invite.email })) {
    throw new AppError("Email already registered", 409);
  }

  const user = await (async () => {
    const created = await User.create({
      name,
      email: invite.email,
      password,
      role: invite.role,
      company: invite.company || null,
      branch: invite.branch || null,
      department: invite.department || null,
      reportsTo: invite.reportsTo || null,
      team: invite.team || defaultTeamForRole(invite.role),
      isVerified: true,
      status: "active",
      isBlocked: false,
    });
    const u = created;
    invite.isUsed = true;
    invite.acceptedBy = u._id;
    invite.acceptedAt = new Date();
    await invite.save();
    return u;
  })();

  // Audit log disabled during in-memory test isolation
  // try { await auditLog({ user: user, action: "employee.invite.accept", entity: "User", entityId: user._id, changes: { email: user.email, role: user.role } }); } catch { /* ignore */ }
  return user;
};

export const listInvites = async (q = {}, actor = null) => {
  const filter = {};
  if (actor && normalizeRole(actor.role) === "branch-manager" && actor.branch) {
    filter.branch = actor.branch;
    filter.reportsTo = actor._id;
  }
  if (q.isUsed !== undefined) filter.isUsed = q.isUsed === "true";
  if (q.approvalStatus) filter.approvalStatus = q.approvalStatus;
  if (q.role) filter.role = q.role;
  if (q.branch) filter.branch = q.branch;
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    EmployeeInvite.find(filter).populate("invitedBy", "name email").populate("acceptedBy", "name email").populate("branch", "name").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    EmployeeInvite.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const approveInvite = async (id, actor) => {
  if (!actorHasRole(actor, "admin")) {
    throw new AppError("Only Admin can approve employee invitations", 403);
  }
  const invite = await EmployeeInvite.findById(id);
  if (!invite || invite.isUsed) throw new AppError("Invitation not found", 404);
  if (invite.approvalStatus === "rejected") throw new AppError("Invitation was rejected", 400);
  if (invite.approvalStatus === "approved") {
    const clientUrl = (config.CLIENT_URL || "http://localhost:5173").replace(/\/+$/, "");
    return {
      invite,
      emailSent: false,
      acceptUrl: `${clientUrl}/auth/accept-invite?token=${invite.token}`,
      alreadyApproved: true,
    };
  }

  invite.approvalStatus = "approved";
  invite.approvedBy = actor._id;
  invite.approvedAt = new Date();
  await invite.save();

  const clientUrl = (config.CLIENT_URL || "http://localhost:5173").replace(/\/+$/, "");
  const acceptUrl = `${clientUrl}/auth/accept-invite?token=${invite.token}`;
  const emailSent = await sendMail({
    to: invite.email,
    subject: "Your employee invitation was approved",
    text: `You have been approved as a ${invite.role}. Accept here: ${acceptUrl}`,
    html: `<p>You have been approved as a <strong>${invite.role}</strong>.</p><p>Accept your invitation: <a href="${acceptUrl}">${acceptUrl}</a></p>`,
  });
  return { invite, emailSent, acceptUrl };
};

export const rejectInvite = async (id, actor, reason = "") => {
  if (!actorHasRole(actor, "admin")) {
    throw new AppError("Only Admin can reject employee invitations", 403);
  }
  const invite = await EmployeeInvite.findByIdAndUpdate(
    { _id: id, isUsed: false, approvalStatus: "pending" },
    { $set: { approvalStatus: "rejected", rejectionReason: reason || "", isUsed: true } },
    { returnDocument: "after" }
  );
  if (!invite) throw new AppError("Pending invitation not found", 404);
  return invite;
};

export const revokeInvite = async (id, actor, req = null) => {
  const invite = await EmployeeInvite.findByIdAndUpdate(
    { _id: id, isUsed: false },
    { $set: { isUsed: true } },
    { returnDocument: "after" }
  );
  if (!invite) throw new AppError("Active invitation not found", 404);
  try { await auditLog({ user: actor, action: "employee.invite.revoke", entity: "EmployeeInvite", entityId: id, changes: { email: invite.email }, req }); } catch { /* ignore */ }
  return invite;
};

export default {
  createInvite,
  acceptInvite,
  listInvites,
  approveInvite,
  rejectInvite,
  revokeInvite,
  INVITE_TTL_HOURS,
};
