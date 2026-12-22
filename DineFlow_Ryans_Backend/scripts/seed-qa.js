import dotenv from "dotenv/config";
import mongoose from "mongoose";
import Product from "../src/model/Product.js";
import User from "../src/model/User.js";
import ProductQuestion from "../src/model/ProductQuestion.js";

const MONGO_URL = process.env.MONGO_URL;
if (!MONGO_URL) {
  console.error("MONGO_URL is not set in .env");
  process.exit(1);
}

const SEED_QUESTIONS = [
  {
    question: "Does this phone support fast charging and what is the battery capacity?",
    answer: "Yes, it supports 25W fast charging and has a 4500mAh battery.",
  },
  {
    question: "Is the screen protected with Gorilla Glass?",
    answer: "Yes, it comes with Gorilla Glass Victus+ protection.",
  },
  {
    question: "What is the camera resolution and does it have optical zoom?",
    answer: "The main camera is 50MP with 3x optical zoom.",
  },
];

async function main() {
  await mongoose.connect(MONGO_URL);
  console.log("Connected to MongoDB");

  // Find up to 3 products
  const products = await Product.find().limit(3).lean();
  if (products.length === 0) {
    console.error("No products found. Seed products first.");
    process.exit(1);
  }

  // Find a customer user
  const customer = await User.findOne({ role: "user" }).lean();
  if (!customer) {
    console.error("No customer user found.");
    process.exit(1);
  }

  let created = 0;
  for (let i = 0; i < products.length; i++) {
    const product = products[i];
    const q = SEED_QUESTIONS[i % SEED_QUESTIONS.length];

    // Check if question already exists
    const exists = await ProductQuestion.findOne({
      product: product._id,
      user: customer._id,
      question: q.question,
    });
    if (exists) {
      console.log(`Skipping existing question for product ${product.name}`);
      continue;
    }

    await ProductQuestion.create({
      product: product._id,
      user: customer._id,
      name: customer.name || "Customer",
      question: q.question,
      answer: q.answer,
      answeredBy: "ECOM Support",
      answeredAt: new Date(),
      status: "answered",
      isPublished: true,
    });
    created++;
    console.log(`Created Q&A for product: ${product.name}`);
  }

  console.log(`\nSeeded ${created} Q&A entries.`);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
