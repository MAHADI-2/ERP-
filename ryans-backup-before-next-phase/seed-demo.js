import "dotenv/config";
import crypto from "node:crypto";
import mongoose from "mongoose";
import Company from "./src/model/Company.js";
import User from "./src/model/User.js";
import Category from "./src/model/Category.js";
import Brand from "./src/model/Brand.js";
import Product from "./src/model/Product.js";
import Order from "./src/model/Order.js";
import ChartOfAccount from "./src/model/ChartOfAccount.js";
import JournalEntry from "./src/model/JournalEntry.js";

const mongoUrl = process.env.MONGO_URL || process.env.MONGO_URI;
const companyName = "DineFlow Demo Company";
const employeeSeeds = [
  { name: "Demo Super Admin", email: "superadmin@demo.dineflow.local", role: "admin", employeeId: "DF-DEMO-ADMIN" },
  { name: "Demo Accountant", email: "accountant@demo.dineflow.local", role: "accountant", employeeId: "DF-DEMO-ACCOUNTANT" },
  { name: "Demo Warehouse Operator", email: "warehouse@demo.dineflow.local", role: "warehouse-operator", employeeId: "DF-DEMO-WAREHOUSE" },
];

const catalog = [
  { category: "Laptops", items: [["AeroBook 14 Pro", 124900], ["AeroBook 15", 89900], ["WorkMate Business 14", 78900], ["Creator Studio 16", 189900], ["FlexBook 2-in-1", 109900]] },
  { category: "Smartphones", items: [["Nova X Pro 256GB", 119900], ["Nova X 128GB", 84900], ["Pulse 5G 256GB", 58900], ["Pulse Lite 128GB", 32900], ["Orbit Note 256GB", 44900]] },
  { category: "Monitors", items: [["ViewMax 27-inch QHD", 38900], ["ViewMax 24-inch IPS", 21900], ["UltraWide 34-inch", 74900], ["ProColor 32-inch 4K", 89900], ["Gaming 27-inch 180Hz", 46900]] },
  { category: "Headphones", items: [["QuietSound Wireless", 24900], ["Studio Monitor Headphones", 18900], ["Everyday ANC Headphones", 9900], ["Sport Buds Pro", 7900], ["True Wireless Earbuds", 5900]] },
  { category: "Keyboards", items: [["Mechanical TKL RGB", 11900], ["Wireless Mechanical 75%", 14900], ["Office Keyboard Compact", 2900], ["Ergonomic Split Keyboard", 8900], ["Gaming Keyboard Full Size", 6900]] },
  { category: "Mice", items: [["Precision Wireless Mouse", 4900], ["Pro Gaming Mouse 26000 DPI", 7900], ["Ergonomic Vertical Mouse", 3900], ["Travel Bluetooth Mouse", 1900], ["Tri-Mode Gaming Mouse", 5900]] },
  { category: "Storage", items: [["Portable SSD 1TB", 13900], ["Portable SSD 2TB", 23900], ["NVMe SSD 1TB", 10900], ["NVMe SSD 2TB", 19900], ["USB-C Flash Drive 256GB", 2900]] },
  { category: "Networking", items: [["Wi-Fi 6 Mesh Router", 15900], ["Wi-Fi 6 Router AX3000", 7900], ["Dual-Band Gigabit Router", 4900], ["8-Port Gigabit Switch", 3900], ["USB-C Wi-Fi Adapter", 1900]] },
  { category: "Tablets", items: [["TabPro 11 256GB", 69900], ["TabPro 11 128GB", 54900], ["TabGo 10.5 128GB", 32900], ["Tab Mini 8 128GB", 29900], ["Tab Lite 10 64GB", 21900]] },
  { category: "Accessories", items: [["65W USB-C GaN Charger", 4900], ["100W USB-C GaN Charger", 7900], ["USB-C Docking Station", 12900], ["Laptop Sleeve 14-inch", 1900], ["USB-C Hub 8-in-1", 3900]] },
];
const brandNames = ["NexaTech", "Northstar", "Aster", "Vertex", "Orbit"];
const slugify = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

async function seedCompany() {
  return Company.findOneAndUpdate(
    { name: companyName },
    { $setOnInsert: { name: companyName, tradingName: "DineFlow Demo", defaultCurrency: "BDT", country: "Bangladesh", countryCode: "BD" } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
}

async function seedEmployees(company) {
  const credentials = [];
  const employees = {};
  for (const seed of employeeSeeds) {
    let user = await User.findOne({ email: seed.email }).select("+password");
    const isNew = !user;
    const generatedPassword = isNew && !process.env.DEMO_SEED_PASSWORD
      ? crypto.randomBytes(24).toString("base64url")
      : null;
    if (!user) {
      user = new User({
        ...seed,
        company: company._id,
        password: process.env.DEMO_SEED_PASSWORD || generatedPassword,
        status: "active",
        isVerified: true,
      });
    } else {
      user.name = seed.name;
      user.role = seed.role;
      user.employeeId = seed.employeeId;
      user.company = company._id;
      user.status = "active";
      user.isVerified = true;
      if (process.env.DEMO_SEED_PASSWORD) user.password = process.env.DEMO_SEED_PASSWORD;
    }
    await user.save();
    employees[seed.role] = user;
    if (generatedPassword) credentials.push({ email: seed.email, password: generatedPassword });
  }
  return { employees, credentials };
}

async function seedCatalog(company) {
  const brands = await Promise.all(brandNames.map((name) => Brand.findOneAndUpdate(
    { slug: slugify(name) },
    { $setOnInsert: { name, slug: slugify(name), country: "Demo" } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  )));
  const products = [];
  let index = 0;
  for (const group of catalog) {
    const category = await Category.findOneAndUpdate(
      { slug: slugify(group.category) },
      { $setOnInsert: { name: group.category, slug: slugify(group.category) } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    for (const [name, price] of group.items) {
      index += 1;
      const sku = `DF-DEMO-${String(index).padStart(3, "0")}`;
      const slug = slugify(name);
      const product = await Product.findOneAndUpdate(
        { slug },
        {
          $set: {
            name,
            slug,
            sku,
            company: company._id,
            category: category._id,
            brand: brands[(index - 1) % brands.length]._id,
            shortDescription: `${name} - quality-tested demo catalog item.`,
            description: `${name} with manufacturer warranty and local support.`,
            price,
            purchaseCost: roundMoney(price * 0.72),
            stock: 25 + (index % 65),
            images: [`https://picsum.photos/seed/dineflow-demo-${String(index).padStart(3, "0")}/800/800`],
            tags: [group.category.toLowerCase(), "demo"],
            status: "published",
            isActive: true,
          },
        },
        { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
      );
      products.push(product);
    }
  }
  return products;
}

async function seedAccounts(company) {
  const definitions = [
    { code: "DEMO-CASH", name: "Demo Cash and Bank", type: "asset" },
    { code: "DEMO-INVENTORY", name: "Demo Inventory", type: "asset" },
    { code: "DEMO-SALES", name: "Demo Sales Revenue", type: "revenue" },
    { code: "DEMO-COGS", name: "Demo Cost of Goods Sold", type: "expense" },
  ];
  const accounts = {};
  for (const definition of definitions) {
    accounts[definition.code] = await ChartOfAccount.findOneAndUpdate(
      { company: company._id, code: definition.code },
      { $setOnInsert: { ...definition, company: company._id, currency: "BDT", isSystem: true } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
  }
  return accounts;
}

async function seedOrders(company, buyer, products, accounts, actor) {
  const results = { delivered: 0, pending: 0, cancelled: 0 };
  for (let index = 1; index <= 100; index += 1) {
    const first = products[((index - 1) * 3) % products.length];
    const second = products[((index - 1) * 7 + 11) % products.length];
    const items = [first, second].map((product, itemIndex) => ({
      product: product._id,
      name: product.name,
      image: product.images[0],
      sku: product.sku,
      price: product.price,
      purchaseCost: product.purchaseCost,
      qty: itemIndex === 0 && index % 4 === 0 ? 2 : 1,
      currency: "BDT",
      exchangeRate: 1,
    }));
    const subtotal = roundMoney(items.reduce((sum, item) => sum + item.price * item.qty, 0));
    const costTotal = roundMoney(items.reduce((sum, item) => sum + item.purchaseCost * item.qty, 0));
    const orderNumber = `DINEFLOW-DEMO-${String(index).padStart(3, "0")}`;
    const status = index <= 40 ? "delivered" : index <= 80 ? "pending" : "cancelled";
    const paid = status === "delivered";
    const deliveredAt = paid ? new Date(Date.now() - index * 6 * 60 * 60 * 1000) : undefined;
    const order = await Order.findOneAndUpdate(
      { orderNumber },
      {
        $set: {
          orderNumber,
          company: company._id,
          user: buyer._id,
          items,
          shippingAddress: {
            name: buyer.name,
            email: buyer.email,
            phone: "+8801700000000",
            address: `${index} Demo Road, Demo Area`,
            division: "Dhaka",
            district: "Dhaka",
            city: "Dhaka",
            area: "Demo",
            addressType: index % 2 ? "Home" : "Office",
          },
          paymentMethod: paid ? "ONLINE" : "COD",
          paymentStatus: paid ? "paid" : status === "cancelled" ? "failed" : "pending",
          orderStatus: status,
          currency: "BDT",
          exchangeRate: 1,
          subtotal,
          shippingFee: 0,
          discount: 0,
          total: subtotal,
          paidAmount: paid ? subtotal : 0,
          ...(deliveredAt ? { deliveredAt } : {}),
        },
      },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
    );
    results[status] += 1;

    if (paid) {
      const entryNumber = `DEMO-AUTO-${orderNumber}`;
      await JournalEntry.findOneAndUpdate(
        { company: company._id, sourceType: "Order", sourceId: order._id, sourceEvent: "paid-delivery" },
        {
          $set: {
            entryNumber,
            entryDate: deliveredAt,
            currency: "BDT",
            description: `Demo automated paid-delivery journal for ${orderNumber}`,
            lines: [
              { account: accounts["DEMO-CASH"]._id, debit: subtotal, credit: 0 },
              { account: accounts["DEMO-SALES"]._id, debit: 0, credit: subtotal },
              { account: accounts["DEMO-COGS"]._id, debit: costTotal, credit: 0 },
              { account: accounts["DEMO-INVENTORY"]._id, debit: 0, credit: costTotal },
            ],
            totalDebit: roundMoney(subtotal + costTotal),
            totalCredit: roundMoney(subtotal + costTotal),
            status: "posted",
            postedBy: actor._id,
            postedAt: deliveredAt,
            createdBy: actor._id,
            createdByName: actor.name,
          },
          $setOnInsert: { sourceType: "Order", sourceId: order._id, sourceEvent: "paid-delivery" },
        },
        { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
      );
    }
  }
  return results;
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Demo seeding is disabled when NODE_ENV=production");
  }
  if (!mongoUrl) throw new Error("Set MONGO_URL or MONGO_URI before running node seed-demo.js");
  let hostname;
  try {
    hostname = new URL(mongoUrl).hostname.toLowerCase();
  } catch {
    throw new Error("MONGO_URL must be a valid MongoDB connection URL");
  }
  if (!["localhost", "127.0.0.1", "::1", "mongo"].includes(hostname) && process.env.DEMO_SEED_ALLOW_REMOTE !== "true") {
    throw new Error("Demo seeding only runs against localhost by default; set DEMO_SEED_ALLOW_REMOTE=true to override explicitly");
  }
  await mongoose.connect(mongoUrl);
  const company = await seedCompany();
  const { employees, credentials } = await seedEmployees(company);
  const products = await seedCatalog(company);
  const accounts = await seedAccounts(company);
  const orders = await seedOrders(company, employees.admin, products, accounts, employees.admin);
  console.log(`Demo seed complete: company=${company.name}, users=${employeeSeeds.length}, products=${products.length}, orders=${Object.values(orders).reduce((a, b) => a + b, 0)}, journals=${orders.delivered}.`);
  console.log(`Order status totals: ${JSON.stringify(orders)}`);
  if (credentials.length) {
    console.log("One-time passwords for newly created demo users:");
    credentials.forEach(({ email, password }) => console.log(`${email}: ${password}`));
  } else if (process.env.DEMO_SEED_PASSWORD) {
    console.log("DEMO_SEED_PASSWORD was applied to the demo employee accounts.");
  }
}

main()
  .catch((error) => {
    console.error("Demo seed failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState) await mongoose.disconnect();
  });
