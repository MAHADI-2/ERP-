import dns from "node:dns";
dns.setServers(["8.8.8.8", "1.1.1.1"]);

import mongoose from "mongoose";
import "dotenv/config";
import app, { startBackgroundJobs } from "./app.js";
import config from "./config.js";

const { port, MONGO_URL } = config;

mongoose
    .connect(MONGO_URL)
    .then(async () => {
        console.log("Database connection successful:", mongoose.connection.name);
        try {
            const { seedDefaultPermissions, seedDefaultGranularRoles } = await import("./EmployeeService&controller/permissionService.js");
            await seedDefaultPermissions();
            await seedDefaultGranularRoles();
            console.log("Role and permission registry seeded");
        } catch (error) {
            console.log("Role and permission registry seed failed:", error.message);
        }
        startBackgroundJobs();
        app.listen(port, () => {
            console.log(`Server running on http://localhost:${port}`);
        });
    })
    .catch((error) => {
        console.log("Database connection failed");
        console.log(error);
    });
