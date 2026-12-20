import dotenv from "dotenv/config";
import mongoose from "mongoose";
import Company from "../src/model/Company.js";
import Product from "../src/model/Product.js";

(async () => {
  const mongoUrl = process.env.MONGO_URL;
  if (!mongoUrl) {
    console.error("MONGO_URL is not set in .env");
    process.exit(1);
  }

  await mongoose.connect(mongoUrl, { serverSelectionTimeoutMS: 30000 });
  console.log(`Connected to database: ${mongoose.connection.name}`);

  const company = await Company.findOne({ name: "Ecom" });
  if (!company) {
    console.error('Company "Ecom" not found. Aborting to avoid misassigning products.');
    await mongoose.disconnect();
    process.exit(1);
  }
  console.log('Target company: "Ecom" (id:', company._id, ")");

  const beforeTotal = await Product.countDocuments();
  const beforeWithCompany = await Product.countDocuments({ company: { $exists: true, $ne: null } });
  const beforeWithoutCompany = beforeTotal - beforeWithCompany;
  console.log(`Before: total=${beforeTotal} withCompany=${beforeWithCompany} withoutCompany=${beforeWithoutCompany}`);

  if (beforeWithoutCompany === 0) {
    console.log("No products need company backfill. Nothing to do.");
    await mongoose.disconnect();
    process.exit(0);
  }

  const result = await Product.updateMany(
    { $or: [{ company: { $exists: false } }, { company: null }] },
    { $set: { company: company._id } }
  );
  console.log(`Backfilled company on ${result.modifiedCount} product(s).`);

  const afterTotal = await Product.countDocuments();
  const afterWithCompany = await Product.countDocuments({ company: company._id });
  const laptopMatch = await Product.countDocuments({
    company: company._id,
    isActive: true,
    status: "published",
    stock: { $gt: 0 },
    $or: [{ name: /laptop/i }, { sku: /laptop/i }, { barcode: /laptop/i }, { tags: /laptop/i }],
  });
  console.log(`After: total=${afterTotal} withEcomCompany=${afterWithCompany}`);
  console.log(`Create Order search (Ecom, "laptop", published, in-stock) now returns: ${laptopMatch} product(s)`);

  await mongoose.disconnect();
  console.log("DONE");
})().catch((err) => {
  console.error("Backfill failed:", err.message);
  process.exit(1);
});
