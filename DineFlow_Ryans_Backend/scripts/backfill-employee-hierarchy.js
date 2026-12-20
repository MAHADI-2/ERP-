import mongoose from "mongoose";
import config from "../src/config.js";
import User from "../src/model/User.js";
import { assertEmployeeManager, allowedManagerRolesFor, defaultTeamForRole } from "../src/utils/employeeHierarchy.js";
import { normalizeRole } from "../src/utils/employeeRoles.js";

const apply = process.argv.includes("--apply");
const idOf = (value) => String(value?._id || value || "");

const main = async () => {
  if (!config.MONGO_URL) throw new Error("MONGO_URL is required");
  await mongoose.connect(config.MONGO_URL);
  const employees = await User.find({ role: { $ne: "user" } })
    .select("role roles company branch assignedWarehouse reportsTo team status isBlocked")
    .lean();
  const recommendations = [];
  for (const employee of employees) {
    const role = normalizeRole(employee.role);
    const update = {};
    if (!employee.team) update.team = defaultTeamForRole(role);
    if (!employee.reportsTo && allowedManagerRolesFor(role).length) {
      const eligible = employees.filter((candidate) => {
        const candidateRoles = [candidate.role, ...(candidate.roles || [])].map(normalizeRole);
        const sameCompany = !employee.company || idOf(candidate.company) === idOf(employee.company);
        const sameBranch = !employee.branch || !candidate.branch || idOf(candidate.branch) === idOf(employee.branch);
        return idOf(candidate._id) !== idOf(employee._id) &&
          candidate.status === "active" &&
          !candidate.isBlocked &&
          sameCompany &&
          sameBranch &&
          allowedManagerRolesFor(role).some((managerRole) => candidateRoles.includes(managerRole));
      });
      if (eligible.length === 1) update.reportsTo = eligible[0]._id;
      else if (eligible.length > 1) update.managerAmbiguous = eligible.length;
    }
    if (!Object.keys(update).length) continue;
    if (update.reportsTo) {
      await assertEmployeeManager({
        reportsTo: update.reportsTo,
        employeeRole: role,
        company: employee.company,
        branch: employee.branch,
        employeeId: employee._id,
      });
    }
    recommendations.push({ employee: idOf(employee._id), role, ...update });
    if (apply) {
      const changes = { ...(update.team ? { team: update.team } : {}), ...(update.reportsTo ? { reportsTo: update.reportsTo } : {}) };
      if (Object.keys(changes).length) await User.updateOne({ _id: employee._id, reportsTo: employee.reportsTo || null }, { $set: changes });
    }
  }
  console.log(JSON.stringify({
    mode: apply ? "apply" : "dry-run",
    scanned: employees.length,
    proposed: recommendations.length,
    ambiguousManagers: recommendations.filter((item) => item.managerAmbiguous).length,
    updates: recommendations,
  }, null, 2));
};

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
