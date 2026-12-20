import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import {
  isEmployeeRole,
  isOfficialEmployeeRole,
  OFFICIAL_EMPLOYEE_ROLES,
  normalizeRole,
} from "../utils/employeeRoles.js";

const USER_ROLES = ["user", ...OFFICIAL_EMPLOYEE_ROLES];

const addressSchema = new mongoose.Schema({
  label: { type: String, default: "Home" },
  name: String,
  phone: String,
  address: { type: String, required: true },
  division: String,
  district: String,
  city: { type: String, required: true },
  area: String,
  isDefault: { type: Boolean, default: false },
});

const compensationItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const payrollProfileSchema = new mongoose.Schema(
  {
    basicSalary: { type: Number, default: 0, min: 0 },
    currency: { type: String, default: "BDT", uppercase: true, trim: true },
    allowances: { type: [compensationItemSchema], default: [] },
    deductions: { type: [compensationItemSchema], default: [] },
  },
  { _id: false },
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, default: "" },
    password: { type: String, required: true, minlength: 6, select: false },
    role: {
      type: String,
      enum: USER_ROLES,
      default: "user",
      index: true,
    },
    employeeId: { type: String, unique: true, sparse: true, trim: true, index: true },
    isBlocked: { type: Boolean, default: false, index: true },
    tokenVersion: { type: Number, default: 0 },
    status: { type: String, enum: ["active", "suspended", "deactivated"], default: "active", index: true },
    isVerified: { type: Boolean, default: false },
    avatar: { type: String, default: "" },
    otpHash: { type: String, select: false },
    otpExpires: { type: Date, select: false },
    otpChannel: { type: String, select: false },
    otpPurpose: { type: String, select: false },
    // Regional assignment for employees.
    assignedDivision: { type: mongoose.Schema.Types.ObjectId, ref: "Division", index: true },
    assignedDistrict: { type: mongoose.Schema.Types.ObjectId, ref: "District", index: true },
    assignedUpazila: { type: mongoose.Schema.Types.ObjectId, ref: "Upazila", index: true },
    assignedWarehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", index: true },
    departmentName: { type: String, trim: true },
    reportsTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    team: { type: String, trim: true, index: true },
    payrollProfile: { type: payrollProfileSchema, default: () => ({}) },
    customerGroup: { type: mongoose.Schema.Types.ObjectId, ref: "CustomerGroup", index: true },
    creditEnabled: { type: Boolean, default: false },
    creditLimit: { type: Number, default: 0, min: 0 },
    creditExposure: { type: Number, default: 0, min: 0 },
    addresses: [addressSchema],
    // Multi-role support (Phase 2)
    roles: [{ type: String, enum: OFFICIAL_EMPLOYEE_ROLES, trim: true, index: true }],
    permissionOverrides: {
      allow: [{ type: String, trim: true, index: true }],
      deny: [{ type: String, trim: true, index: true }],
      updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      updatedAt: { type: Date },
    },
    // Company/branch/department assignment (Phase 1)
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", index: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", index: true },
    department: { type: String, trim: true, index: true },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

userSchema.virtual("address").get(function () {
  return this.addresses?.find((a) => a.isDefault) || this.addresses?.[0];
});

userSchema.pre("save", async function () {
  if (!this.isModified("password")) {
    return;
  }
  this.password = await bcrypt.hash(this.password, 10);
});

userSchema.index({ branch: 1, role: 1, status: 1, name: 1 });
userSchema.index({ assignedWarehouse: 1, role: 1, status: 1, name: 1 });
userSchema.index({ reportsTo: 1, branch: 1, company: 1, status: 1 });

userSchema.methods.matchPassword = function (plain) {
  return bcrypt.compare(plain, this.password);
};

userSchema.methods.isCustomer = function () {
  return this.role === "user" && !(Array.isArray(this.roles) && this.roles.length);
};

userSchema.methods.isEmployee = function () {
  return this.allRoles().some(isEmployeeRole);
};

userSchema.methods.isSuperAdmin = function () {
  return this.hasRole("admin");
};

userSchema.methods.isBusinessOwner = function () {
  return this.hasRole("business-owner");
};

userSchema.methods.isOfficialEmployeeRole = function () {
  return this.allRoles().some(isOfficialEmployeeRole);
};

userSchema.methods.isActiveStatus = function () {
  return this.status === "active" && !this.isBlocked;
};

userSchema.methods.canLogin = function () {
  return this.status === "active" && !this.isBlocked && this.isVerified;
};

userSchema.methods.hasRole = function (role) {
  const normalized = normalizeRole(role);
  if (normalized === null) return false;
  return this.allRoles().includes(normalized);
};

userSchema.methods.hasAnyRole = function (roles) {
  if (!Array.isArray(roles)) return this.hasRole(roles);
  return roles.some((r) => this.hasRole(r));
};

userSchema.methods.allRoles = function () {
  const set = new Set();
  for (const role of [this.role, ...(Array.isArray(this.roles) ? this.roles : [])]) {
    const normalized = normalizeRole(role);
    if (normalized) set.add(normalized);
  }
  return [...set];
};

export const EMPLOYEE_ROLE_LIST = OFFICIAL_EMPLOYEE_ROLES;

export default mongoose.model("User", userSchema);
