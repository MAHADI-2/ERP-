import mongoose from "mongoose";
import { EMPLOYEE_ROLES } from "../utils/employeeRoles.js";

const employeeAssignmentSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    role: { type: String, enum: EMPLOYEE_ROLES, required: true },
    source: { type: String, enum: ["employee-api", "legacy-sync"], default: "employee-api", index: true },
    division: { type: mongoose.Schema.Types.ObjectId, ref: "Division" },
    district: { type: mongoose.Schema.Types.ObjectId, ref: "District" },
    upazila: { type: mongoose.Schema.Types.ObjectId, ref: "Upazila" },
    warehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse" },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", index: true },
    activeFrom: { type: Date, default: Date.now, required: true },
    activeTo: Date,
    isActive: { type: Boolean, default: true, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true, collection: "employeeAssignments" }
);

employeeAssignmentSchema.pre("validate", function () {
  if (!this.division && !this.district && !this.upazila && !this.warehouse && !this.branch) {
    this.invalidate("warehouse", "An assignment must include a regional or branch scope");
  }
  if (this.activeTo && this.activeTo <= this.activeFrom) {
    this.invalidate("activeTo", "Assignment end must be after its start");
  }
});

employeeAssignmentSchema.index({ employee: 1, isActive: 1, activeFrom: 1, activeTo: 1 });
employeeAssignmentSchema.index({ division: 1, district: 1, upazila: 1, warehouse: 1, branch: 1, isActive: 1 });

export default mongoose.model("EmployeeAssignment", employeeAssignmentSchema);
