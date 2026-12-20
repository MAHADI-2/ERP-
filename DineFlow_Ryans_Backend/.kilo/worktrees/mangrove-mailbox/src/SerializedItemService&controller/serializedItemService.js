import AppError from "../utils/AppError.js";
import SerializedItem from "../model/SerializedItem.js";

const companyFor = (actor) => actor.company;

export const registerSerializedItems = async (body, actor) => {
  const company = companyFor(actor);
  if (!company) throw new AppError("Company scope is required", 403);
  if (!body.product || !body.warehouse || !Array.isArray(body.serialNumbers) || body.serialNumbers.length === 0) {
    throw new AppError("product, warehouse and serialNumbers are required", 400);
  }
  const serialNumbers = [...new Set(body.serialNumbers.map((value) => String(value || "").trim()).filter(Boolean))];
  if (serialNumbers.length !== body.serialNumbers.length) throw new AppError("Serial/IMEI values must be non-empty and unique in this request", 400);

  const docs = serialNumbers.map((serialNumber) => ({
    company,
    product: body.product,
    productVariant: body.productVariant || undefined,
    warehouse: body.warehouse,
    serialNumber,
    imei: body.imeiBySerial?.[serialNumber] || undefined,
    status: "received",
    batchNumber: body.batchNumber || undefined,
    grn: body.grn || undefined,
    history: [{
      action: "received",
      toWarehouse: body.warehouse,
      referenceType: "GRN",
      referenceId: body.grn || undefined,
      performedBy: actor._id,
      note: body.note,
    }],
  }));
  try {
    return await SerializedItem.insertMany(docs);
  } catch (error) {
    if (error?.code === 11000) throw new AppError("One or more serial/IMEI values already exist in this company", 409);
    throw error;
  }
};

export const lookupSerializedItem = async (actor, value) => {
  const item = await SerializedItem.findOne({
    company: companyFor(actor),
    $or: [{ serialNumber: value }, { imei: value }],
  }).populate("product", "name sku").populate("warehouse", "name").populate("order", "orderNumber");
  if (!item) throw new AppError("Serialized item not found", 404);
  return item;
};

export const listSerializedItems = (actor, query = {}) => SerializedItem.find({
  company: companyFor(actor),
  ...(query.warehouse ? { warehouse: query.warehouse } : {}),
  ...(query.product ? { product: query.product } : {}),
  ...(query.status ? { status: query.status } : {}),
}).sort({ createdAt: -1 }).limit(500);
