import dotenv from "dotenv/config";
import mongoose from "mongoose";
import User from "../src/model/User.js";
import Company from "../src/model/Company.js";
import Branch from "../src/model/Branch.js";
import Warehouse from "../src/model/Warehouse.js";
import {
  OFFICIAL_EMPLOYEE_ROLES,
  isEmployeeRole,
} from "../src/utils/employeeRoles.js";

// ── Safety gate ──
const NODE_ENV = process.env.NODE_ENV || "development";
const ALLOW_DEMO = process.env.ALLOW_DEMO === "true";
if (NODE_ENV === "production" && !ALLOW_DEMO) {
  console.error("Refusing to seed demo users in production. Set ALLOW_DEMO=true to override.");
  process.exit(1);
}

const DEMO_PASSWORD = process.env.DEMO_PASSWORD;
if (!DEMO_PASSWORD) {
  console.error("DEMO_PASSWORD is not set in .env");
  process.exit(1);
}

const MONGO_URL = process.env.MONGO_URL;
if (!MONGO_URL) {
  console.error("MONGO_URL is not set in .env");
  process.exit(1);
}

// ── Role → assignment map ──
// Each role gets sensible default assignments so dashboards show real data.
const ROLE_ASSIGNMENTS = {
  admin: { role: "admin", company: null, branch: null, warehouse: null, departmentName: "Administration", team: "System" },
  "business-owner": { role: "business-owner", company: null, branch: null, warehouse: null, departmentName: "Ownership", team: "Executive" },
  "branch-manager": { role: "branch-manager", company: null, branch: null, warehouse: null, departmentName: "Branch Operations", team: "Branch" },
  "operations-manager": { role: "operations-manager", company: null, branch: null, warehouse: null, departmentName: "Operations", team: "Operations" },
  "warehouse-manager": { role: "warehouse-manager", company: null, branch: null, warehouse: null, departmentName: "Warehouse", team: "Warehouse" },
  "warehouse-operator": { role: "warehouse-operator", company: null, branch: null, warehouse: null, departmentName: "Warehouse", team: "Fulfillment" },
  "delivery-coordinator": { role: "delivery-coordinator", company: null, branch: null, warehouse: null, departmentName: "Logistics", team: "Delivery" },
  accountant: { role: "accountant", company: null, branch: null, warehouse: null, departmentName: "Finance", team: "Accounting" },
  "customer-support-agent": { role: "customer-support-agent", company: null, branch: null, warehouse: null, departmentName: "Customer Support", team: "Support" },
  "procurement-manager": { role: "procurement-manager", company: null, branch: null, warehouse: null, departmentName: "Procurement", team: "Purchasing" },
  "product-manager": { role: "product-manager", company: null, branch: null, warehouse: null, departmentName: "Catalog", team: "Products" },
  "marketing-manager": { role: "marketing-manager", company: null, branch: null, warehouse: null, departmentName: "Marketing", team: "Campaigns" },
  "sales-representative": { role: "sales-representative", company: null, branch: null, warehouse: null, departmentName: "Sales", team: "Field" },
};

const DEMO_USER_TEMPLATE = (role, nameSuffix, assignment) => ({
  name: `Demo ${nameSuffix}`,
  email: `${role}@demo.com`,
  password: DEMO_PASSWORD,
  role: assignment.role,
  isVerified: true,
  status: "active",
  isBlocked: false,
  employeeId: `DEMO-${role.toUpperCase().replace(/-/g, "_")}`,
  departmentName: assignment.departmentName,
  team: assignment.team,
  ...(assignment.company ? { company: assignment.company } : {}),
  ...(assignment.branch ? { branch: assignment.branch } : {}),
  ...(assignment.warehouse ? { assignedWarehouse: assignment.warehouse } : {}),
});

(async () => {
  try {
    await mongoose.connect(MONGO_URL);
    console.log(`Connected to database: ${mongoose.connection.name}`);

    // ── Ensure company exists ──
    let company = await Company.findOne().sort({ createdAt: 1 });
    if (!company) {
      company = await Company.create({
        name: "Demo Company",
        tradingName: "DemoCo",
        registrationNumber: "DEMO-REG-001",
        taxId: "DEMO-TIN-001",
        contactEmail: "admin@demo.com",
        contactPhone: "+8801000000000",
        address: { city: "Dhaka", division: null, district: null, upazila: null },
        defaultCurrency: "BDT",
        country: "Bangladesh",
        isActive: true,
      });
      console.log(`Created demo company: ${company.name} (${company._id})`);
    } else {
      console.log(`Using existing company: ${company.name} (${company._id})`);
    }

    // ── Ensure branches exist ──
    let branches = await Branch.find({ company: company._id });
    if (branches.length === 0) {
      branches = await Branch.insertMany([
        {
          company: company._id,
          name: "Demo Branch - Main",
          code: "MAIN",
          address: { street: "Demo Street 1", city: "Dhaka", division: null, district: null, upazila: null },
          isActive: true,
        },
        {
          company: company._id,
          name: "Demo Branch - North",
          code: "NORTH",
          address: { street: "Demo Street 2", city: "Dhaka", division: null, district: null, upazila: null },
          isActive: true,
        },
      ]);
      console.log(`Created ${branches.length} demo branches`);
    } else {
      console.log(`Using ${branches.length} existing branches`);
    }

    // ── Ensure warehouses exist ──
    let warehouses = await Warehouse.find({ company: company._id });
    if (warehouses.length === 0) {
      warehouses = await Warehouse.insertMany([
        {
          company: company._id,
          branch: branches[0]._id,
          name: "Demo Warehouse - Central",
          code: "CENTRAL",
          division: null,
          district: null,
          upazila: null,
          address: "Demo Warehouse Address, Central",
          phone: "+8801000000001",
          email: "warehouse@demo.com",
          isActive: true,
        },
        {
          company: company._id,
          branch: branches[1]?._id || branches[0]._id,
          name: "Demo Warehouse - North",
          code: "NORTH",
          division: null,
          district: null,
          upazila: null,
          address: "Demo Warehouse Address, North",
          phone: "+8801000000002",
          email: "warehouse-north@demo.com",
          isActive: true,
        },
      ]);
      console.log(`Created ${warehouses.length} demo warehouses`);
    } else {
      console.log(`Using ${warehouses.length} existing warehouses`);
    }

    // ── Populate assignment references ──
    const mainBranch = branches[0];
    const northBranch = branches[1] || branches[0];
    const centralWarehouse = warehouses[0];
    const northWarehouse = warehouses[1] || warehouses[0];

    ROLE_ASSIGNMENTS["business-owner"].company = company._id;
    ROLE_ASSIGNMENTS["branch-manager"].branch = mainBranch._id;
    ROLE_ASSIGNMENTS["operations-manager"].company = company._id;
    ROLE_ASSIGNMENTS["warehouse-manager"].warehouse = centralWarehouse._id;
    ROLE_ASSIGNMENTS["warehouse-manager"].branch = mainBranch._id;
    ROLE_ASSIGNMENTS["warehouse-operator"].warehouse = centralWarehouse._id;
    ROLE_ASSIGNMENTS["warehouse-operator"].branch = mainBranch._id;
    ROLE_ASSIGNMENTS["delivery-coordinator"].company = company._id;
    ROLE_ASSIGNMENTS.accountant.company = company._id;
    ROLE_ASSIGNMENTS.accountant.branch = mainBranch._id;
    ROLE_ASSIGNMENTS["customer-support-agent"].company = company._id;
    ROLE_ASSIGNMENTS["procurement-manager"].company = company._id;
    ROLE_ASSIGNMENTS["procurement-manager"].branch = mainBranch._id;
    ROLE_ASSIGNMENTS["product-manager"].company = company._id;
    ROLE_ASSIGNMENTS["marketing-manager"].company = company._id;
    ROLE_ASSIGNMENTS["sales-representative"].branch = mainBranch._id;

    // ── Create/update demo users ──
    const results = [];
    for (const role of OFFICIAL_EMPLOYEE_ROLES) {
      const assignment = ROLE_ASSIGNMENTS[role];
      const existing = await User.findOne({ email: `${role}@demo.com` }).select("_id email role status isVerified");

      if (existing) {
        // Update in place (safe to run twice) — never delete.
        // Use findOneAndSave so the pre-save password hook runs (updateOne bypasses it).
        const userDoc = await User.findById(existing._id);
        if (userDoc) {
          userDoc.name = `Demo ${assignment.departmentName || role}`;
          userDoc.password = DEMO_PASSWORD; // hashed by pre-save hook on save()
          userDoc.role = assignment.role;
          userDoc.isVerified = true;
          userDoc.status = "active";
          userDoc.isBlocked = false;
          userDoc.employeeId = `DEMO-${role.toUpperCase().replace(/-/g, "_")}`;
          userDoc.departmentName = assignment.departmentName;
          userDoc.team = assignment.team;
          if (assignment.company) userDoc.company = assignment.company;
          if (assignment.branch) userDoc.branch = assignment.branch;
          if (assignment.warehouse) userDoc.assignedWarehouse = assignment.warehouse;
          await userDoc.save();
        }
        results.push({ role, email: existing.email, status: "updated", id: existing._id });
        console.log(`Updated demo user: ${existing.email} (${role})`);
      } else {
        const user = await User.create(DEMO_USER_TEMPLATE(role, assignment.departmentName || role, assignment));
        results.push({ role, email: user.email, status: "created", id: user._id });
        console.log(`Created demo user: ${user.email} (${role})`);
      }
    }

    // ── Create/update demo customer user ──
    const customerEmail = "customer@demo.com";
    const existingCustomer = await User.findOne({ email: customerEmail }).select("_id email role status isVerified");
    if (existingCustomer) {
      const customerDoc = await User.findById(existingCustomer._id);
      if (customerDoc) {
        customerDoc.name = "Demo Customer";
        customerDoc.password = DEMO_PASSWORD;
        customerDoc.role = "user";
        customerDoc.isVerified = true;
        customerDoc.status = "active";
        customerDoc.isBlocked = false;
        await customerDoc.save();
      }
      results.push({ role: "customer", email: existingCustomer.email, status: "updated", id: existingCustomer._id });
      console.log(`Updated demo customer: ${existingCustomer.email}`);
    } else {
      const customer = await User.create({
        name: "Demo Customer",
        email: customerEmail,
        password: DEMO_PASSWORD,
        role: "user",
        isVerified: true,
        status: "active",
        isBlocked: false,
      });
      results.push({ role: "customer", email: customer.email, status: "created", id: customer._id });
      console.log(`Created demo customer: ${customer.email}`);
    }

    console.log("\n═════════════════════════════════════════════════════════════");
    console.log("Demo users ready. Email format: <role>@demo.com");
    console.log("Customer: customer@demo.com");
    console.log(`Password: ${DEMO_PASSWORD}`);
    console.log("═════════════════════════════════════════════════════════════\n");

    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error("Failed to seed demo users:", error.message);
    try { await mongoose.disconnect(); } catch { /* ignore */ }
    process.exit(1);
  }
})();