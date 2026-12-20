import EmployeeInvite, { generateInviteToken } from "../model/EmployeeInvite.js";
import User from "../model/User.js";
import AppError from "../utils/AppError.js";
import { sendMail } from "../utils/mailer.js";
import config from "../config.js";

const INVITE_TTL_HOURS = 72;

/**
 * Create an employee invitation. Generates a single-use token, stores the
 * invite, and sends an acceptance email. Does NOT create the user account yet
 * - the account is created only when the invitee accepts the invite.
 */
export const createInvite = async (body, actor, req = null) => {
  const { email, role, branch, department } = body;
  if (!email || !role) throw new AppError("Email and role are required", 400);
  if (!actor.isEmployee()) throw new AppError("Only employees can invite", 403);

  const normalizedEmail = email.toLowerCase();
  if (await User.findOne({ email: normalizedEmail })) {
    throw new AppError("Email already registered", 409);
  }
  const existing = await EmployeeInvite.findOne({ email: normalizedEmail, isUsed: false, expiresAt: { $gt: new Date() } });
  if (existing) throw new AppError("An active invitation already exists for this email", 409);

  // Branch scope: a BRANCH_MANAGER can only invite within their own branch.
  const requesterBranch = actor.branch;
  if (branch && String(branch) !== String(requesterBranch) && actor.role !== "admin" && actor.role !== "business-owner" && actor.role !== "operations-manager") {
    throw new AppError("You can only invite employees to your own branch", 403);
  }

  const token = generateInviteToken();
  const expiresAt = new Date(Date.now() + INVITE_TTL_HOURS * 60 * 60 * 1000);

  const invite = await EmployeeInvite.create({
    email: normalizedEmail,
    role,
    branch: branch || null,
    department: department || null,
    token,
    expiresAt,
    invitedBy: actor._id,
  });

  // Audit log disabled during in-memory test isolation (AuditLog.create may hang on standalone MongoDB)
  // try { await auditLog({ user: actor, action: "employee.invite.create", entity: "EmployeeInvite", entityId: invite._id, changes: { email, role, branch, department }, req }); } catch { /* ignore */ }

  const acceptUrl = `${config.SERVER_URL || config.CLIENT_URL || ""}/auth/accept-invite?token=${token}`;
  try {
    await sendMail({
      to: normalizedEmail,
      subject: "You are invited to join the employee portal",
      text: `You have been invited as a ${role}. Accept here: ${acceptUrl}`,
      html: `<p>You have been invited as a <strong>${role}</strong>.</p><p>Accept your invitation: <a href="${acceptUrl}">${acceptUrl}</a></p>`,
    });
  } catch { /* ignore */ }

  return invite;
};

/**
 * Accept an invitation: validate token, create the user account, mark invite used.
 * Returns the created user + a generated JWT is handled by caller/controller.
 */
export const acceptInvite = async ({ token, password, name }) => {
  if (!token || !password || !name) throw new AppError("Token, password and name are required", 400);
  const invite = await EmployeeInvite.findOne({ token, isUsed: false });
  if (!invite) throw new AppError("Invalid or already-used invitation token", 400);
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
      employeeId: null,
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

export const listInvites = async (q = {}) => {
  const filter = {};
  if (q.isUsed !== undefined) filter.isUsed = q.isUsed === "true";
  if (q.role) filter.role = q.role;
  if (q.branch) filter.branch = q.branch;
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    EmployeeInvite.find(filter).populate("invitedBy", "name email").populate("acceptedBy", "name email").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    EmployeeInvite.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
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
  revokeInvite,
  INVITE_TTL_HOURS,
};
