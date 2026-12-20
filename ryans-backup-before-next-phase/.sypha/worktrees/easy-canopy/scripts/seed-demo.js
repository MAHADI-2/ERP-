import dotenv from "dotenv/config";
import mongoose from "mongoose";
import User from "../src/model/User.js";
import Product from "../src/model/Product.js";
import Order from "../src/model/Order.js";

const MONGO_URL = process.env.MONGO_URL;

const FIRST_NAMES = ["Ahmed", "Fatima", "Mohammed", "Aisha", "Ali", "Khadija", "Omar", "Zainab", "Hassan", "Fatema", "Ibrahim", "Maryam", "Yusuf", "Sumaiya", "Khalid", "Nosheen", "Bilal", "Amina", "Tariq", "Sadia", "Imran", "Hina", "Farhan", "Nadia", "Saad", "Rabia", "Usman", "Mehwish", "Hamza", "Zara", "Danish", "Hiba", "Sami", "Saba", "Asad", "Laila", "Rizwan", "Tasneem", "Kamran", "Anum", "Javed", "Shazia", "Nadeem", "Farah", "Rashid", "Sana", "Ahmad", "Saba"];
const LAST_NAMES = ["Khan", "Ahmed", "Hussain", "Ali", "Sheikh", "Malik", "Raza", "Mirza", "Qureshi", "Siddiqui", "Ansari", "Farooq", "Butt", "Chaudhry", "Zaman", "Iqbal", "Nasir", "Akram", "Aziz", "Rehman", "Majeed", "Kareem", "Jamil", "Lateef", "Saeed", "Wahid", "Saleem", "Hafiz", "Imtiaz", "Tanvir", "Aslam", "Bashir", "Manzoor", "Munir", "Shabbir", "Tariq", "Mahmood", "Shaukat", "Rafique", "Yasin", "Hanif", "Qadir"];
const CITIES = ["Dhaka", "Chittagong", "Sylhet", "Rajshahi", "Khulna", "Barisal", "Rangpur", "Mymensingh"];
const ADDRESSES = ["House 12, Road 4, Block C", "Flat 5A, Green View Apt", "Vill: North Para, PO: Bazar", "House 7/A, Dhanmondi", "Road 2, Gulshan-1", "Village: East Para", "House 3, Lane 6", "Apt 101, Sunrise Tower"];
const PRODUCT_NAMES = ["Esy Electric Kettle", "Esy Rice Cooker", "Esy Blender", "Esy Toaster", "Esy Iron", "Esy Fan", "Esy LED Bulb", "Esy Battery", "Esy Charger", "Esy Cable"];
const BRAND_NAMES = ["Esy", "Samsung", "LG", "Sony", "Panasonic", "Philips", "Walton", "Singer", "Hitachi", "Sharp"];

async function seed() {
  await mongoose.connect(MONGO_URL);
  console.log("Connected to database");

  // Check existing data
  const existingUsers = await User.countDocuments({ role: "user" });
  const existingOrders = await Order.countDocuments();
  const existingProducts = await Product.countDocuments({ isActive: true });

  console.log(`Existing: users=${existingUsers}, orders=${existingOrders}, products=${existingProducts}`);

  // Create 100 customers if not enough
  if (existingUsers < 100) {
    const needed = 100 - existingUsers;
    const usersToCreate = [];
    for (let i = 0; i < needed; i++) {
      const fn = FIRST_NAMES[i % FIRST_NAMES.length];
      const ln = LAST_NAMES[i % LAST_NAMES.length];
      const email = `customer${existingUsers + i + 1}@example.com`;
      usersToCreate.push({
        name: `${fn} ${ln}`,
        email: email.toLowerCase(),
        password: "$2a$10$hashplaceholder",
        role: "user",
        phone: `01${Math.floor(Math.random() * 900000000 + 100000000)}`,
        isVerified: true,
        isBlocked: false,
        status: "active",
      });
    }
    await User.insertMany(usersToCreate, { ordered: false });
    console.log(`Created ${usersToCreate.length} customers`);
  }

  // Fetch existing products for orders
  const products = await Product.find({ isActive: true }).limit(100).lean();
  if (products.length === 0) {
    console.log("No products found! Cannot create orders.");
    await mongoose.disconnect();
    return;
  }
  console.log(`Found ${products.length} products to use in orders`);

  // Fetch existing customers
  const customers = await User.find({ role: "user" }).limit(200).lean();
  if (customers.length === 0) {
    console.log("No customers found! Cannot create orders.");
    await mongoose.disconnect();
    return;
  }
  console.log(`Found ${customers.length} customers to use in orders`);

  // Create 50 orders if not enough
  if (existingOrders < 50) {
    const needed = 50 - existingOrders;
    const ordersToCreate = [];
    const statuses = ["pending", "confirmed", "processing", "shipped", "out-for-delivery", "delivered", "cancelled", "returned"];
    const paymentMethods = ["COD", "ONLINE", "SSLCOMMERZ"];
    const paymentStatuses = ["pending", "paid", "collected", "failed"];

    for (let i = 0; i < needed; i++) {
      const customer = customers[Math.floor(Math.random() * customers.length)];
      const numItems = Math.floor(Math.random() * 3) + 1;
      const items = [];
      let subtotal = 0;

      for (let j = 0; j < numItems; j++) {
        const product = products[Math.floor(Math.random() * products.length)];
        const qty = Math.floor(Math.random() * 3) + 1;
        const price = product.price || Math.floor(Math.random() * 50000) + 1000;
        const itemTotal = price * qty;
        subtotal += itemTotal;
        items.push({
          product: product._id,
          name: product.name,
          price: price,
          qty: qty,
          image: product.images?.[0] || "",
          brand: product.brand,
          category: product.category,
        });
      }

      const shippingFee = Math.floor(Math.random() * 100) + 0;
      const discount = Math.floor(Math.random() * 500);
      const total = subtotal + shippingFee - discount;
      const status = statuses[Math.floor(Math.random() * statuses.length)];
      const paymentMethod = paymentMethods[Math.floor(Math.random() * paymentMethods.length)];
      const paymentStatus = status === "delivered" ? (paymentMethod === "COD" ? "collected" : "paid") : paymentStatuses[Math.floor(Math.random() * paymentStatuses.length)];

      const orderDate = new Date(Date.now() - Math.floor(Math.random() * 90) * 24 * 60 * 60 * 1000);

      ordersToCreate.push({
        orderNumber: `RYN-${Date.now().toString(36).toUpperCase()}-${i}`,
        user: customer._id,
        items: items,
        shippingAddress: {
          name: customer.name,
          email: customer.email,
          phone: customer.phone || "01XXXXXXXXX",
          address: ADDRESSES[Math.floor(Math.random() * ADDRESSES.length)],
          city: CITIES[Math.floor(Math.random() * CITIES.length)],
          division: "Dhaka",
          district: "Dhaka",
        },
        paymentMethod: paymentMethod,
        paymentStatus: paymentStatus,
        orderStatus: status,
        subtotal: subtotal,
        shippingFee: shippingFee,
        discount: discount,
        total: total,
        paidAmount: paymentStatus === "paid" || paymentStatus === "collected" ? total : 0,
        createdAt: orderDate,
        updatedAt: orderDate,
      });
    }

    await Order.insertMany(ordersToCreate, { ordered: false });
    console.log(`Created ${ordersToCreate.length} orders`);
  }

  // Final counts
  const finalUsers = await User.countDocuments({ role: "user" });
  const finalOrders = await Order.countDocuments();
  const finalProducts = await Product.countDocuments({ isActive: true });
  console.log(`\nFinal counts: users=${finalUsers}, orders=${finalOrders}, products=${finalProducts}`);

  await mongoose.disconnect();
  console.log("Done!");
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
