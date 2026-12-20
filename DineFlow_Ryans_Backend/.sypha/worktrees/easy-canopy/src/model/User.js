import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import {
  isEmployeeRole,
  isOfficialEmployeeRole,
  isSuperAdminRole,
  isBusinessOwnerRole,
  isCustomerRole,
  EMPLOYEE_ROLES,
} from "../utils/employeeRoles.js";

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

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, default: "" },
    password: { type: String, required: true, minlength: 6, select: false },
    role: {
      type: String,
      enum: ["user", "admin", "manager", "sr", "marketing", "business-owner", "branch-manager", "operations-manager", "product-manager", "procurement-manager", "warehouse-manager", "warehouse-operator", "sales-representative", "marketing-manager", "accountant", "customer-support-agent", "delivery-coordinator"],
      default: "user",
      index: true,
    },
    employeeId: { type: String, unique: true, sparse: true, trim: true, index: true },
    isBlocked: { type: Boolean, default: false, index: true },
    status: { type: String, enum: ["active", "suspended", "deactivated"], default: "active", index: true },
    isVerified: { type: Boolean, default: false },
    avatar: { type: String, default: "" },
    otpHash: { type: String, select: false },
    otpExpires: { type: Date, select: false },
    otpChannel: { type: String, select: false },
    otpPurpose: { type: String, select: false },
    // Regional assignment for employees (Manager / SR / Marketing)
    assignedDivision: { type: mongoose.Schema.Types.ObjectId, ref: "Division", index: true },
    assignedDistrict: { type: mongoose.Schema.Types.ObjectId, ref: "District", index: true },
    assignedUpazila: { type: mongoose.Schema.Types.ObjectId, ref: "Upazila", index: true },
    assignedWarehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", index: true },
    departmentName: { type: String, trim: true },
    addresses: [addressSchema],
    // Multi-role support (Phase 2)
    roles: [{ type: String, trim: true, index: true }],
    // Company/branch/department assignment (Phase 1)
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", index: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", index: true },
    department: { type: String, trim: true, index: true },
  },
  { timestamps: true }
);

userSchema.pre("save", async function () {
  if (!this.isModified("password")) {
    return;
  }
  this.password = await bcrypt.hash(this.password, 10);
});

userSchema.methods.matchPassword = function (plain) {
  return bcrypt.compare(plain, this.password);
};

userSchema.methods.isCustomer = function () {
  return this.role === "user";
};

userSchema.methods.isEmployee = function () {
  return isEmployeeRole(this.role);
};

userSchema.methods.isSuperAdmin = function () {
  return isSuperAdminRole(this.role);
};

userSchema.methods.isBusinessOwner = function () {
  return isBusinessOwnerRole(this.role);
};

userSchema.methods.isOfficialEmployeeRole = function () {
  return isOfficialEmployeeRole(this.role);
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
  return this.role === normalized || (Array.isArray(this.roles) && this.roles.includes(normalized));
};

userSchema.methods.hasAnyRole = function (roles) {
  if (!Array.isArray(roles)) return this.hasRole(roles);
  return roles.some((r) => this.hasRole(r));
};

userSchema.methods.allRoles = function () {
  const set = new Set();
  if (this.role) set.add(this.role);
  if (Array.isArray(this.roles)) this.roles.forEach((r) => set.add(r));
  return [...set];
};

export const EMPLOYEE_ROLE_LIST = EMPLOYEE_ROLES;

export default mongoose.model("User", userSchema);
