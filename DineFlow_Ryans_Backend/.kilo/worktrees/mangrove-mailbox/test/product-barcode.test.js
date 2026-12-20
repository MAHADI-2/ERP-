import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { connectTestMongo } from "./helpers/memoryMongo.js";
import Product from "../src/model/Product.js";
import ProductVariant from "../src/model/ProductVariant.js";
import { assignProductBarcode, lookupBarcode } from "../src/ProductService&controller/productService.js";

let mongod;

test.before(async () => {
  mongod = await connectTestMongo(mongoose);
});

test.after(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

test("barcode lookup resolves products and embedded variants and reports unknown values", async () => {
  const product = await Product.create({
    name: "Barcode test product",
    slug: "barcode-test-product",
    sku: "BC-PRODUCT-1",
    barcode: "P-TEST-100",
    price: 10,
    variants: [{ name: "Blue", sku: "BC-VARIANT-1", barcode: "V-TEST-100", price: 12 }],
  });

  const productResult = await lookupBarcode("P-TEST-100");
  assert.equal(productResult.found, true);
  assert.equal(productResult.type, "product");
  assert.equal(String(productResult.product._id), String(product._id));

  const variantResult = await lookupBarcode("V-TEST-100");
  assert.equal(variantResult.found, true);
  assert.equal(variantResult.type, "variant");
  assert.equal(variantResult.item.sku, "BC-VARIANT-1");

  assert.deepEqual(await lookupBarcode("NO-MATCH"), { found: false, value: "NO-MATCH" });
});

test("barcode assignment is deterministic and safely re-runnable", async () => {
  const product = await Product.create({
    name: "Unlabelled product",
    slug: "unlabelled-product",
    sku: "BC-PRODUCT-2",
    price: 10,
  });

  const first = await assignProductBarcode(product._id);
  const second = await assignProductBarcode(product._id);
  assert.equal(first.barcode, second.barcode);
  assert.match(first.barcode, /^P[0-9A-F]{24}$/);
  assert.equal((await lookupBarcode(first.barcode)).found, true);
});

test("barcode lookup rejects ambiguous matches", async () => {
  await Product.create({
    name: "Ambiguous product",
    slug: "ambiguous-product",
    sku: "BC-PRODUCT-3",
    barcode: "DUPLICATE-BC",
    price: 10,
  });
  const parent = await Product.create({
    name: "Ambiguous variant parent",
    slug: "ambiguous-variant-parent",
    sku: "BC-PRODUCT-4",
    price: 10,
    variants: [{ name: "Duplicate", sku: "BC-VARIANT-4", barcode: "DUPLICATE-BC", price: 12 }],
  });
  await assert.rejects(() => lookupBarcode("DUPLICATE-BC"), { statusCode: 409 });
  assert.ok(parent._id);
});

test("barcode lookup resolves standalone variant records", async () => {
  const product = await Product.create({
    name: "Standalone variant parent",
    slug: "standalone-variant-parent",
    sku: "BC-PRODUCT-5",
    price: 10,
  });
  await ProductVariant.create({
    product: product._id,
    name: "Standalone variant",
    sku: "BC-VARIANT-5",
    barcode: "V-TEST-500",
    price: 14,
  });

  const result = await lookupBarcode("V-TEST-500");
  assert.equal(result.found, true);
  assert.equal(result.type, "variant");
  assert.equal(result.item.sku, "BC-VARIANT-5");
});
