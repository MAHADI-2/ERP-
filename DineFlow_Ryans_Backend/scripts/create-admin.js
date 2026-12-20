import dotenv from "dotenv/config";
import mongoose from "mongoose";
import readline from "node:readline";
import User from "../src/model/User.js";

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

const question = (prompt) =>
  new Promise((resolve) => rl.question(prompt, (answer) => resolve(answer.trim())));

// Read a password with echo disabled so it is never displayed or logged.
const readPassword = (prompt) =>
  new Promise((resolve) => {
    const chunks = [];
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdout.write(prompt);
    const onData = (chunk) => {
      const str = chunk.toString();
      // Carriage return / Enter
      if (str === "\r" || str === "\n") {
        process.stdout.write("\n");
        process.stdin.setRawMode(false);
        process.stdin.pause();
        process.stdin.removeListener("data", onData);
        rl.close();
        resolve(Buffer.concat(chunks).toString());
        return;
      }
      // Backspace / delete
      if (str === "\u0008" || str === "\u007f") {
        if (chunks.length > 0) {
          chunks.pop();
          process.stdout.write("\b \b");
        }
        return;
      }
      // Ctrl+C abort
      if (str === "\u0003") {
        process.stdout.write("\n");
        process.stdin.setRawMode(false);
        process.stdin.pause();
        process.stdin.removeListener("data", onData);
        rl.close();
        process.exit(1);
      }
      if (str.length === 1 && str >= " ") {
        chunks.push(Buffer.from(str));
        process.stdout.write("*");
      }
    };
    process.stdin.on("data", onData);
  });

(async () => {
  try {
    const mongoUrl = process.env.MONGO_URL;
    if (!mongoUrl) {
      console.error("MONGO_URL is not set in .env");
      process.exit(1);
    }

    await mongoose.connect(mongoUrl);
    console.log(`Connected to database: ${mongoose.connection.name}`);

    const existingAdmin = await User.findOne({
      $or: [{ role: "admin" }, { roles: "admin" }],
    }).select("_id");
    if (existingAdmin) {
      console.log("A Super Admin already exists. Aborting to protect the first-admin creation rule.");
      await mongoose.disconnect();
      process.exit(0);
    }

    const name = await question("Full name: ");
    if (!name) throw new Error("Name is required");
    const email = await question("Email address: ");
    if (!email) throw new Error("Email is required");
    const password = await readPassword("Password (hidden): ");
    if (!password || password.length < 8) throw new Error("Password must be at least 8 characters");

    const user = await User.create({
      name,
      email: email.toLowerCase(),
      password,
      role: "admin",
      isVerified: true,
    });

    console.log(`\nSuper Admin created: ${user.email} (id: ${user._id})`);
    console.log("Save this password securely. It will not be shown again.");
    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error("Failed to create Super Admin:", error.message);
    try { await mongoose.disconnect(); } catch { /* ignore */ }
    process.exit(1);
  }
})();
