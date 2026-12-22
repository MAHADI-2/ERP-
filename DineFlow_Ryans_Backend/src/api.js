import express from "express";
import RateLimit from "express-rate-limit";
import multer from "multer";
import AppError from "./utils/AppError.js";
import { uploadAvatarImage, uploadProductImages, uploadTaskAttachments } from "./utils/cloudinaryUploads.js";

import * as authController from "./userService&controller/authController.js";
import * as brandController from "./BrandService&controller/brandController.js";
import * as categoryController from "./CategoryService&controller/categoryController.js";
import * as productController from "./ProductService&controller/productController.js";
import * as cartController from "./CartService&controller/cartController.js";
import * as wishlistController from "./WishlistService&controller/wishlistController.js";
import * as compareController from "./CompareService&controller/compareController.js";
import * as orderController from "./OrderService&controller/orderController.js";
import * as paymentController from "./PaymentService&controller/paymentController.js";
import * as reviewController from "./ReviewService&controller/reviewController.js";
import * as couponController from "./CouponService&controller/couponController.js";
import * as bannerController from "./BannerService&controller/bannerController.js";
import * as alertController from "./AlertService&controller/alertController.js";
import * as warrantyController from "./WarrantyService&controller/warrantyController.js";
import * as ccBuilderController from "./CCBuilderService&controller/ccBuilderController.js";
import * as pcBuilderController from "./PCBuilderService&controller/pcBuilderController.js";
import * as qnaController from "./QnAService&controller/qnaController.js";
import * as dashboardController from "./DashboardService&controller/dashboardController.js";

import * as inventoryController from "./InventoryService&controller/inventoryController.js";
import * as regionalController from "./RegionalService&controller/regionalController.js";
import * as employeeController from "./EmployeeService&controller/employeeController.js";
import * as hrController from "./EmployeeService&controller/hrController.js";
import * as inviteController from "./EmployeeService&controller/inviteController.js";
import * as customerController from "./CustomerService&controller/customerController.js";
import * as campaignController from "./MarketingService&controller/campaignController.js";
import * as directiveController from "./DirectiveService&controller/directiveController.js";
import * as notificationController from "./NotificationService&controller/notificationController.js";
import { notificationsStream } from "./NotificationService&controller/notificationStream.js";
import * as smsController from "./SMSService&controller/smsController.js";
import * as expenseController from "./ExpenseService&controller/expenseController.js";
import * as auditLogController from "./AuditLogService&controller/auditLogController.js";
import * as voucherController from "./VoucherService&controller/voucherController.js";
import * as financeController from "./FinanceService&controller/financeController.js";
import * as workspaceController from "./EmployeeService&controller/workspaceController.js";
import * as webrtcController from "./WebRTCService&controller/webrtcController.js";
import * as returnController from "./ReturnService&controller/returnController.js";
import * as companyController from "./CompanyService&controller/companyController.js";
import * as permissionController from "./EmployeeService&controller/permissionController.js";
import * as biController from "./BIAnalyticsService&controller/biAnalyticsController.js";
import * as supplierController from "./SupplierService&controller/supplierController.js";
import * as purchaseRequestController from "./PurchaseRequestService&controller/purchaseRequestController.js";
import * as purchaseOrderController from "./PurchaseOrderService&controller/purchaseOrderController.js";
import * as productionController from "./ProductionService&controller/productionController.js";
import * as goodsReceivedNoteController from "./GoodsReceivedNoteService&controller/goodsReceivedNoteController.js";
import * as supplierPaymentController from "./SupplierPaymentService&controller/supplierPaymentController.js";
import * as courierController from "./CourierService&controller/courierController.js";
import * as shipmentController from "./CourierService&controller/shipmentController.js";
import * as stockValuationController from "./InventoryService&controller/stockValuationController.js";
import * as poPdfController from "./PurchaseOrderService&controller/poPdfController.js";
import * as productCsvController from "./ProductService&controller/productCsvController.js";
import * as supplierProductCatalogController from "./SupplierProductCatalogService&controller/supplierProductCatalogController.js";
import * as supplierInvoiceController from "./SupplierInvoiceService&controller/supplierInvoiceController.js";
import * as customerGroupController from "./CustomerGroupService&controller/customerGroupController.js";
import * as shippingZoneController from "./ShippingZoneService&controller/shippingZoneController.js";
import * as accountingController from "./AccountingService&controller/accountingController.js";
import * as accountingPeriodController from "./AccountingService&controller/accountingPeriodController.js";
import * as supportTicketController from "./SupportTicketService&controller/supportTicketController.js";
import * as supportCallController from "./SupportTicketService&controller/supportCallController.js";
import * as customerTaskController from "./CustomerTaskService&controller/customerTaskController.js";
import * as employeeTaskController from "./EmployeeTaskService&controller/employeeTaskController.js";
import * as cashBankAccountController from "./CashBankAccountService&controller/cashBankAccountController.js";
import * as cityController from "./CityService&controller/cityController.js";
import * as deliveryZoneController from "./DeliveryZoneService&controller/deliveryZoneController.js";
import * as wholesalePricingController from "./WholesalePricingService&controller/wholesalePricingController.js";
import * as pickingInstructionController from "./PickingInstructionService&controller/pickingInstructionController.js";
import * as refundController from "./RefundService&controller/refundController.js";
import * as codSettlementController from "./CodSettlementService&controller/codSettlementController.js";
import * as pricingController from "./PricingService&controller/pricingController.js";
import * as productRevisionController from "./ProductService&controller/productRevisionController.js";
import * as reconciliationController from "./InventoryService&controller/reconciliationController.js";
import * as geographyController from "./GeographyService&controller/geographyController.js";
import * as chatbotController from "./ChatbotService&controller/chatbotController.js";
import * as teamController from "./TeamService&controller/teamController.js";
import * as operationsControlController from "./OperationsControlService&controller/operationsControlController.js";
import * as comparisonAnalyticsController from "./AnalyticsService&controller/comparisonAnalyticsController.js";
import * as commercialDocumentController from "./CommercialDocumentService&controller/commercialDocumentController.js";
import * as serializedItemController from "./SerializedItemService&controller/serializedItemController.js";
import * as posController from "./PosService&controller/posController.js";
import * as batchTrackingController from "./InventoryService&controller/batchTrackingController.js";
import { downloadCommercialDocumentPdf } from "./CommercialDocumentService&controller/commercialDocumentPdf.js";

import { AUTH, optionalAUTH, isEmployee, isCustomer, roleIn, regionalAccess } from "./midleware/Authentication/AUTH.js";
import { requirePermission, requireAnyRole, requireCompanyScope, requireBranchScope, requireWarehouseScope, requireRegionScope, requireEmployeeStatus } from "./midleware/Authorization/permissionMiddleware.js";
import { EMPLOYEE_ROLES } from "./utils/employeeRoles.js";
import { cacheMiddleware } from "./midleware/cacheMiddleware.js";

// CSV upload: memory storage so controller can read req.file.buffer
const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});
const supportCallStartLimiter = RateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => String(req.user._id),
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: "fail", message: "Too many support calls. Please try again later." },
});
const voiceSessionLimiter = RateLimit({
  windowMs: 60 * 1000,
  max: 20,
  keyGenerator: (req) => String(req.user._id),
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: "fail", message: "এআই ভয়েস সেশনের অনুরোধ বেশি হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।" },
});
const voiceTranscriptLimiter = RateLimit({
  windowMs: 60 * 1000,
  max: 120,
  keyGenerator: (req) => String(req.user._id),
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: "fail", message: "কথোপকথন সংরক্ষণ করার অনুরোধ বেশি হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।" },
});

const router = express.Router();
export const paymentRouter = express.Router();

paymentRouter.post("/init", AUTH, paymentController.init);
paymentRouter.post("/success/:tranId", paymentController.success);
paymentRouter.post("/fail/:tranId", paymentController.fail);
paymentRouter.post("/cancel/:tranId", paymentController.cancel);
paymentRouter.post("/ipn", paymentController.ipn);

// ==================== AUTH ====================
router.post("/auth/register", authController.register);
router.post("/auth/verify-otp", authController.verifyOtp);
router.post("/auth/resend-otp", authController.resendOtp);
router.post("/auth/login", authController.login);
router.post("/auth/logout", AUTH, authController.logout);
router.post("/auth/login-otp", authController.sendLoginOtp);
router.post("/auth/verify-login-otp", authController.verifyLoginOtp);
router.post("/auth/forgot-password", authController.forgotPassword);
router.post("/auth/reset-password", authController.resetPassword);
router.get("/auth/me", AUTH, authController.getMe);
router.put("/auth/me", AUTH, authController.updateMe);
router.put("/auth/change-password", AUTH, authController.changePassword);
// Staff portal workspace - employees only. Customers (role "user") are rejected.
router.get("/me/workspace", AUTH, workspaceController.staffAccessGate, workspaceController.getWorkspace);
router.get("/staff/my-work", AUTH, requireEmployeeStatus(), requireAnyRole(...EMPLOYEE_ROLES), teamController.getMyWork);
router.get("/staff/team", AUTH, requireEmployeeStatus(), requirePermission("team.view"), teamController.getTeam);
router.get("/staff/work-overview", AUTH, requireEmployeeStatus(), requireAnyRole("admin", "business-owner"), teamController.getWorkOverview);
router.get("/staff/team/stuck", AUTH, requireEmployeeStatus(), requirePermission("team.view"), teamController.getStuckWork);
router.get("/staff/team/overdue", AUTH, requireEmployeeStatus(), requirePermission("team.view"), teamController.getOverdueWork);
router.get("/staff/team/approvals", AUTH, requireEmployeeStatus(), requirePermission("team.view"), teamController.getApprovals);
router.post("/staff/team/approvals/purchase-requests/:requestId/approve", AUTH, requireEmployeeStatus(), requirePermission("team.view"), teamController.approvePurchaseRequest);
router.get("/staff/team/:employeeId", AUTH, requireEmployeeStatus(), requirePermission("team.view"), teamController.getTeamDetail);
router.patch("/staff/team/work/:taskId/reassign", AUTH, requireEmployeeStatus(), requirePermission("team.reassign"), teamController.reassignWork);
router.post("/staff/team/work/:taskId/remind", AUTH, requireEmployeeStatus(), requirePermission("team.remind"), teamController.remindWork);
router.post("/staff/team/work/:taskId/note", AUTH, requireEmployeeStatus(), requirePermission("team.reassign"), teamController.addWorkNote);
router.post("/staff/team/work/:taskId/escalate", AUTH, requireEmployeeStatus(), requirePermission("team.reassign"), teamController.escalateWork);
// Staff dashboard: role-scoped KPIs, pending tasks, approvals, work queue and alerts.
router.get("/staff/dashboard", AUTH, requireEmployeeStatus(), requirePermission("reports.view"), dashboardController.getStaffDashboard);
router.post("/staff/operations/orders/assign", AUTH, requireEmployeeStatus(), requireAnyRole("admin", "operations-manager"), requirePermission("work.assign"), operationsControlController.assignUnassignedOrder);
router.post("/staff/operations/orders/bulk-assign", AUTH, requireEmployeeStatus(), requireAnyRole("admin", "operations-manager"), requirePermission("work.assign"), operationsControlController.bulkAssignUnassignedOrders);
router.post("/staff/operations/orders/:parentTaskId/delegate", AUTH, requireEmployeeStatus(), requireAnyRole("admin", "warehouse-manager"), requirePermission("work.assign"), operationsControlController.delegateWarehouseWork);
router.post("/staff/operations/warehouse/bulk-delegate", AUTH, requireEmployeeStatus(), requireAnyRole("admin", "warehouse-manager"), requirePermission("work.assign"), operationsControlController.bulkDelegateWarehouseWork);
router.post("/staff/operations/shipments/:id/assign-coordinator", AUTH, requireEmployeeStatus(), requireAnyRole("admin", "operations-manager"), requirePermission("work.assign"), operationsControlController.assignShipmentToCoordinator);
router.post("/staff/operations/shipments/:id/failed-delivery-decision", AUTH, requireEmployeeStatus(), requireAnyRole("admin", "operations-manager"), requirePermission("shipment.track"), operationsControlController.decideFailedDelivery);
router.post(
  "/assistant/chat",
  AUTH,
  requireEmployeeStatus(),
  requireAnyRole("admin", "business-owner", "operations-manager", "accountant"),
  requirePermission("reports.view"),
  chatbotController.chat
);
router.post("/customer-assistant/chat", optionalAUTH, chatbotController.customerChat);
router.get("/staff/reports", AUTH, requireEmployeeStatus(), requirePermission("reports.view"), dashboardController.getStaffReports);
router.get("/staff/period-close", AUTH, requireEmployeeStatus(), requirePermission("finance.view"), dashboardController.getPeriodCloseStatus);
router.get("/staff/payments", AUTH, requireEmployeeStatus(), requirePermission("finance.view"), dashboardController.getPaymentVerificationList);
router.get("/staff/visits", AUTH, requireEmployeeStatus(), requirePermission("ticket.view"), dashboardController.getCustomerVisits);
router.get("/staff/targets", AUTH, requireEmployeeStatus(), requirePermission("reports.view"), dashboardController.getSalesTargets);
router.post("/auth/me/avatar", AUTH, uploadAvatarImage, authController.uploadAvatar);
router.post("/auth/addresses", AUTH, authController.addAddress);
router.put("/auth/addresses/:id", AUTH, authController.updateAddress);
router.delete("/auth/addresses/:id", AUTH, authController.deleteAddress);

// ==================== BRANDS ====================
router.get("/brands", cacheMiddleware, brandController.getBrands);
router.get("/brands/top", cacheMiddleware, brandController.getTopBrands);
router.get("/brands/featured", cacheMiddleware, brandController.getFeaturedBrands);
router.get("/brands/by-category/:categorySlug", cacheMiddleware, brandController.getBrandsByCategory);
router.get("/brands/admin/all", AUTH, requirePermission("product.view"), brandController.getAllBrandsAdmin);
router.get("/brands/admin/stats", AUTH, requirePermission("product.view"), brandController.getBrandStats);
router.post("/brands", AUTH, requirePermission("product.publish"), brandController.createBrand);
router.post("/brands/bulk", AUTH, requirePermission("product.publish"), brandController.bulkCreateBrands);
router.put("/brands/:id", AUTH, requirePermission("product.publish"), brandController.updateBrand);
router.patch("/brands/:id/toggle-active", AUTH, requirePermission("product.publish"), brandController.toggleActive);
router.patch("/brands/:id/toggle-featured", AUTH, requirePermission("product.publish"), brandController.toggleFeatured);
router.delete("/brands/:id", AUTH, requirePermission("product.publish"), brandController.deleteBrand);
router.get("/brands/:idOrSlug/products", cacheMiddleware, brandController.getBrandProducts);
router.get("/brands/:idOrSlug", cacheMiddleware, brandController.getBrand);

// ==================== CATEGORIES ====================
router.get("/categories", cacheMiddleware, categoryController.getCategories);
router.get("/categories/tree", cacheMiddleware, categoryController.getCategoryTree);
router.get("/categories/menu", categoryController.getCategoryMenu);
router.get("/categories/top", cacheMiddleware, categoryController.getTopCategories);
router.post("/categories", AUTH, requirePermission("product.publish"), categoryController.createCategory);
router.post("/categories/bulk", AUTH, requirePermission("product.publish"), categoryController.createBulkCategories);
router.put("/categories/:id", AUTH, requirePermission("product.publish"), categoryController.updateCategory);
router.delete("/categories/:id", AUTH, requirePermission("product.publish"), categoryController.deleteCategory);

// ==================== PRODUCTS ====================
router.get("/category-prices/:categoryName", cacheMiddleware, productController.getCategoryPrices);
router.get("/products", optionalAUTH, cacheMiddleware, productController.getProducts);
router.get("/products/barcode-lookup", AUTH, requireEmployeeStatus(), requirePermission("inventory.view"), productController.lookupBarcode);
router.post("/products/:id/barcode", AUTH, requireEmployeeStatus(), requirePermission("product.publish"), productController.assignProductBarcode);
router.get("/products/filters", cacheMiddleware, productController.getFilters);
router.get("/products/collections", cacheMiddleware, productController.getCollections);
router.get("/products/suggest", cacheMiddleware, productController.suggest);
router.get("/products/flash-sale", cacheMiddleware, productController.getFlashSales);
router.get("/products/recently-viewed", AUTH, productController.getRecentlyViewed);
router.get("/products/emi/banks", cacheMiddleware, productController.emiBanks);
router.get("/products/emi/calculate", cacheMiddleware, productController.emiCalculate);
router.post("/products", AUTH, requireEmployeeStatus(), requirePermission("product.create"), productController.createProduct);
router.post("/products/images", AUTH, requireEmployeeStatus(), requirePermission("product.create"), uploadProductImages, productController.uploadProductImages);
router.put("/products/:id", AUTH, requireEmployeeStatus(), requirePermission("product.publish"), productController.updateProduct);
router.delete("/products/:id", AUTH, requireEmployeeStatus(), requirePermission("product.archive"), productController.deleteProduct);
router.post("/products/:id/flash-sale", AUTH, requireEmployeeStatus(), requirePermission("product.publish"), productController.setFlashSale);
router.delete("/products/:id/flash-sale", AUTH, requireEmployeeStatus(), requirePermission("product.publish"), productController.removeFlashSale);
router.get("/products/:id/price-history", cacheMiddleware, productController.getPriceHistory);
router.get("/products/:id/price", cacheMiddleware, pricingController.getProductPrice);
router.get("/products/:id/revisions", productRevisionController.getProductRevisions);
// CSV import/export must come before :idOrSlug to avoid route conflict
router.get("/products/export-csv", AUTH, requireEmployeeStatus(), requirePermission("product.publish"), productCsvController.exportProductsCsv);
router.post("/products/import-csv", AUTH, requireEmployeeStatus(), requirePermission("product.create"), csvUpload.single("file"), productCsvController.importProductsCsv);
router.get("/products/:idOrSlug", optionalAUTH, cacheMiddleware, productController.getProduct);

// Product approval workflow
router.post("/products/:id/submit-for-approval", AUTH, requireEmployeeStatus(), requirePermission("product.approve"), productController.submitProductForApproval);
router.post("/products/:id/approve", AUTH, requirePermission("product.approve"), productController.approveProduct);
router.post("/products/:id/publish", AUTH, requireEmployeeStatus(), requirePermission("product.publish"), productController.publishProduct);
router.post("/products/:id/reject", AUTH, requireEmployeeStatus(), requirePermission("product.approve"), productController.rejectProduct);
router.post("/products/:id/archive", AUTH, requireEmployeeStatus(), requirePermission("product.archive"), productController.archiveProduct);
router.post("/products/:id/suspend", AUTH, requireEmployeeStatus(), requirePermission("product.archive"), productController.suspendProduct);
router.post("/products/:id/reactivate", AUTH, requireEmployeeStatus(), requirePermission("product.archive"), productController.reactivateProduct);
router.post("/products/bulk-update", AUTH, requireEmployeeStatus(), requirePermission("product.publish"), productController.bulkUpdateProducts);
router.get("/products/:id/sales-history", AUTH, requireEmployeeStatus(), requirePermission("product.publish"), productController.getProductSalesHistory);
router.get("/products/:id/profit-margin", AUTH, requireEmployeeStatus(), requirePermission("product.publish"), productController.getProductProfitMargin);

// ==================== CART ====================
router.get("/cart", AUTH, cartController.getCart);
router.post("/cart", AUTH, cartController.addItem);
router.put("/cart/:productId", AUTH, cartController.updateQty);
router.delete("/cart/:productId", AUTH, cartController.removeItem);
router.delete("/cart", AUTH, cartController.clear);

// ==================== WISHLIST ====================
router.get("/wishlist", AUTH, wishlistController.getWishlist);
router.post("/wishlist/toggle/:productId", AUTH, wishlistController.toggle);

// ==================== COMPARE ====================
router.get("/compare", compareController.compare);

// ==================== ORDERS ====================
router.post("/orders", AUTH, orderController.createOrder);
router.post("/pos/sales", AUTH, requireEmployeeStatus(), requirePermission(["order.process", "payment.view"]), orderController.createPosSale);
router.get("/orders/my", AUTH, orderController.myOrders);
router.get("/orders/admin/all", AUTH, requireEmployeeStatus(), requirePermission("order.view"), orderController.listAll);
router.post("/commercial-documents", AUTH, requireEmployeeStatus(), requirePermission(["order.process", "finance.manage"]), commercialDocumentController.createDocument);
router.get("/commercial-documents", AUTH, requireEmployeeStatus(), requirePermission("order.view"), commercialDocumentController.listDocuments);
router.get("/commercial-documents/:id", AUTH, requireEmployeeStatus(), requirePermission("order.view"), commercialDocumentController.getDocument);
router.get("/commercial-documents/:id/pdf", AUTH, requireEmployeeStatus(), requirePermission("order.view"), downloadCommercialDocumentPdf);
router.patch("/commercial-documents/:id/status", AUTH, requireEmployeeStatus(), requirePermission(["order.process", "finance.manage"]), commercialDocumentController.updateDocumentStatus);
router.post("/commercial-documents/:id/revise", AUTH, requireEmployeeStatus(), requirePermission(["order.process", "finance.manage"]), commercialDocumentController.reviseDocument);
router.patch("/orders/:id/status", AUTH, requireEmployeeStatus(), requirePermission("order.process"), regionalAccess, orderController.updateStatus);
router.post("/serialized-items", AUTH, requireEmployeeStatus(), requirePermission(["inventory.receive", "inventory.adjust"]), serializedItemController.registerSerializedItems);
router.get("/serialized-items", AUTH, requireEmployeeStatus(), requirePermission("inventory.view"), serializedItemController.listSerializedItems);
router.get("/serialized-items/lookup/:value", AUTH, requireEmployeeStatus(), requirePermission("inventory.view"), serializedItemController.lookupSerializedItem);
router.post("/pos/sessions/open", AUTH, requireEmployeeStatus(), requirePermission(["order.process", "payment.view"]), posController.openSession);
router.post("/pos/sessions/close", AUTH, requireEmployeeStatus(), requirePermission(["order.process", "payment.view"]), posController.closeSession);
router.get("/pos/sessions/:id", AUTH, requireEmployeeStatus(), requirePermission(["order.view", "payment.view"]), posController.getSession);
router.get("/pos/sessions/:id/summary", AUTH, requireEmployeeStatus(), requirePermission(["order.view", "payment.view"]), posController.sessionSummary);
router.get("/inventory/batches/expiry-report", AUTH, requireEmployeeStatus(), requirePermission("inventory.view"), batchTrackingController.expiryReport);
router.post("/inventory/batches/fefo", AUTH, requireEmployeeStatus(), requirePermission("inventory.view"), batchTrackingController.allocateFefo);
router.post("/inventory/batches/dispose", AUTH, requireEmployeeStatus(), requirePermission("inventory.adjust"), batchTrackingController.disposeBatch);
router.post("/orders/:id/collect-cod", AUTH, requirePermission("cod.view"), orderController.collectCodPayment);
router.get("/orders/:id", AUTH, orderController.getOrder);
router.get("/orders/:id/history", AUTH, orderController.getOrderHistory);
router.get("/orders/:id/payments", AUTH, orderController.getOrderPayments);
router.get("/orders/:id/voucher", AUTH, voucherController.downloadVoucher);
router.get("/orders/:id/invoice", AUTH, orderController.getInvoice);
router.post("/orders/:id/cancel", AUTH, orderController.cancelOrder);
router.post("/orders/:id/pay", AUTH, orderController.payNow);
// Follow-up: delivery-address correction and follow-up completion. Only the
// order's delivery address can be corrected; the customer profile is never
// touched, and corrections are locked once the product is on the delivery
// vehicle (orderStatus shipped or later).
router.patch("/orders/:id/delivery-address", AUTH, requireEmployeeStatus(), requireAnyRole("admin", "sales-representative", "branch-manager", "operations-manager"), requirePermission("order.process"), orderController.updateDeliveryAddress);
router.patch("/orders/:id/follow-up/complete", AUTH, requireEmployeeStatus(), requireAnyRole("admin", "sales-representative", "branch-manager", "operations-manager"), requirePermission("order.process"), orderController.completeFollowUp);
router.get("/orders/follow-up/pending", AUTH, requireEmployeeStatus(), requireAnyRole("admin", "sales-representative", "branch-manager", "operations-manager"), requirePermission("customer.view"), orderController.listFollowUpPending);

// ==================== RETURNS ====================
router.post("/returns", AUTH, isCustomer, returnController.requestReturn);
router.get("/returns/my", AUTH, isCustomer, returnController.listReturns);
router.get("/returns/window-config", AUTH, returnController.getReturnWindowConfig);
router.get("/returns", AUTH, requirePermission("return.view"), returnController.listReturns);
router.get("/returns/:id", AUTH, returnController.getReturn);
router.patch("/returns/:id/status", AUTH, requirePermission("return.manage"), regionalAccess, returnController.updateReturnStatus);
router.post("/returns/:id/quality-inspection", AUTH, requirePermission("inventory.receive"), returnController.processQualityInspection);
router.post("/returns/:id/resolution", AUTH, requirePermission("return.manage"), returnController.processResolution);
router.post("/returns/:id/close", AUTH, requirePermission("return.manage"), returnController.closeReturn);

// ==================== REFUNDS (requested -> approved -> processing -> completed | rejected | failed) ====================
router.get("/refunds", AUTH, requirePermission("refund.view"), refundController.listRefunds);
router.get("/refunds/:id", AUTH, requirePermission("refund.view"), refundController.getRefund);
router.get("/orders/:id/refund-cap", AUTH, requirePermission("refund.view"), refundController.getRefundCap);
router.post("/refunds", AUTH, requireEmployeeStatus(), requirePermission("refund.request"), refundController.createRefund);
router.post("/refunds/:id/approve", AUTH, requireEmployeeStatus(), requirePermission("refund.approve"), refundController.approveRefund);
router.post("/refunds/:id/reject", AUTH, requireEmployeeStatus(), requirePermission("refund.approve"), refundController.rejectRefund);
router.post("/refunds/:id/process", AUTH, requireEmployeeStatus(), requirePermission("refund.approve"), refundController.startProcessing);
router.post("/refunds/:id/complete", AUTH, requireEmployeeStatus(), requirePermission("refund.complete"), refundController.completeRefund);
router.post("/refunds/:id/fail", AUTH, requireEmployeeStatus(), requirePermission("refund.complete"), refundController.failRefund);

// ==================== COD SETTLEMENTS ====================
router.get("/cod-settlements", AUTH, requirePermission("cod.view"), codSettlementController.listSettlements);
router.get("/cod-settlements/pending", AUTH, requirePermission("cod.view"), codSettlementController.listPendingCod);
router.post("/cod-settlements/reconcile", AUTH, requirePermission("cod.view"), csvUpload.single("file"), codSettlementController.reconcileCodSettlements);
router.get("/cod-settlements/:id", AUTH, requirePermission("cod.view"), codSettlementController.getSettlement);
router.post("/cod-settlements", AUTH, requireEmployeeStatus(), requirePermission("cod.settle"), codSettlementController.createSettlement);
router.post("/cod-settlements/:id/remittance", AUTH, requireEmployeeStatus(), requirePermission("cod.settle"), codSettlementController.recordRemittance);
router.post("/cod-settlements/:id/verify", AUTH, requireEmployeeStatus(), requirePermission("cod.settle"), codSettlementController.verifySettlement);
router.post("/cod-settlements/:id/dispute", AUTH, requirePermission("cod.settle"), codSettlementController.disputeSettlement);

// ==================== PAYMENTS ====================
router.post("/payment/init", AUTH, paymentController.init);
router.post("/payment/success/:tranId", paymentController.success);
router.post("/payment/fail/:tranId", paymentController.fail);
router.post("/payment/cancel/:tranId", paymentController.cancel);
router.post("/payment/ipn", paymentController.ipn);
router.post("/payments/success", paymentController.success);
router.post("/payments/fail", paymentController.fail);
router.post("/payments/cancel", paymentController.cancel);
router.post("/payments/ipn", paymentController.ipn);

// ==================== REVIEWS ====================
router.get("/reviews/product/:productId", cacheMiddleware, reviewController.getProductReviews);
router.post("/reviews", AUTH, reviewController.addReview);
router.post("/reviews/:id/helpful", AUTH, reviewController.toggleHelpful);
router.delete("/reviews/:id", AUTH, reviewController.deleteReview);

// ==================== PRODUCT Q&A ====================
router.get("/questions/product/:productId", cacheMiddleware, qnaController.getProductQuestions);
router.post("/questions", AUTH, qnaController.askQuestion);
router.get("/questions/admin/all", AUTH, requirePermission(["qa.answer", "qa.moderate"]), qnaController.listAll);
router.get("/questions/my", AUTH, qnaController.getMyQuestions);
router.patch("/questions/:id/answer", AUTH, requirePermission("qa.answer"), qnaController.answer);
router.patch("/questions/:id/hide", AUTH, requirePermission("qa.moderate"), qnaController.hideQuestion);
router.delete("/questions/:id", AUTH, requirePermission(["qa.answer", "qa.moderate"]), qnaController.remove);
router.post("/questions/:id/helpful", AUTH, qnaController.toggleHelpful);

// ==================== COUPONS ====================
router.post("/coupons/validate", optionalAUTH, couponController.validate);
router.get("/coupons", AUTH, requirePermission("coupon.view"), couponController.list);
router.post("/coupons", AUTH, requirePermission("coupon.manage"), couponController.create);
router.put("/coupons/:id", AUTH, requirePermission("coupon.manage"), couponController.update);
router.delete("/coupons/:id", AUTH, requirePermission("coupon.manage"), couponController.remove);

// ==================== BANNERS ====================
router.get("/banners", cacheMiddleware, bannerController.getBanners);
router.post("/banners", AUTH, requirePermission("coupon.manage"), bannerController.create);
router.put("/banners/:id", AUTH, requirePermission("coupon.manage"), bannerController.update);
router.delete("/banners/:id", AUTH, requirePermission("coupon.manage"), bannerController.remove);

// ==================== ALERTS ====================
router.get("/alerts", AUTH, alertController.myAlerts);
router.post("/alerts", AUTH, alertController.subscribe);
router.delete("/alerts/:id", AUTH, alertController.remove);

// ==================== WARRANTY ====================
router.get("/warranty/check/:code", cacheMiddleware, warrantyController.check);
router.get("/warranty/my", AUTH, warrantyController.mine);
router.post("/warranty/:id/claims", AUTH, warrantyController.submitClaim);
router.get("/warranty/admin/all", AUTH, requirePermission("warranty.view"), warrantyController.listAll);
router.get("/warranty/analytics", AUTH, requirePermission("warranty.view"), warrantyController.getWarrantyAnalytics);
router.patch("/warranty/:id/serial", AUTH, requirePermission("warranty.manage"), warrantyController.setSerial);
router.patch("/warranty/:id/claims/:claimId", AUTH, requirePermission("warranty.manage"), warrantyController.updateClaim);

// ==================== PC BUILDER ====================
router.post("/pc-builder/check", pcBuilderController.check);
router.post("/pc-builder/options/:slot", pcBuilderController.options);
router.get("/pc-builder/share/:code", cacheMiddleware, pcBuilderController.shared);
router.post("/pc-builder", AUTH, pcBuilderController.save);
router.get("/pc-builder/my", AUTH, pcBuilderController.mine);
router.post("/pc-builder/:id/add-to-cart", AUTH, pcBuilderController.addToCart);
router.delete("/pc-builder/:id", AUTH, pcBuilderController.remove);

// ==================== CC CAMERA BUILDER ====================
router.get("/cc-builder/slots", cacheMiddleware, ccBuilderController.slots);
router.post("/cc-builder/check", ccBuilderController.check);
router.get("/cc-builder/options/:slot", cacheMiddleware, ccBuilderController.options);
router.get("/cc-builder/share/:code", cacheMiddleware, ccBuilderController.shared);
router.post("/cc-builder", AUTH, ccBuilderController.save);
router.get("/cc-builder/my", AUTH, ccBuilderController.mine);
router.post("/cc-builder/:id/add-to-cart", AUTH, ccBuilderController.addToCart);
router.delete("/cc-builder/:id", AUTH, ccBuilderController.remove);

// ==================== ADMIN DASHBOARD ====================
router.get("/admin/dashboard", AUTH, requirePermission("reports.view"), dashboardController.getDashboard);
router.get("/admin/dashboard/comprehensive", AUTH, requirePermission("reports.view"), dashboardController.getComprehensiveDashboard);
router.get("/admin/stats", AUTH, requirePermission("reports.view"), dashboardController.getAdminStats);
router.get("/admin/revenue", AUTH, requirePermission("reports.view"), dashboardController.getRevenueReport);
router.get("/admin/financial", AUTH, requirePermission("reports.view"), dashboardController.getFinancialReport);

// Dashboard drill-down lists (each dashboard card links to a real filtered page)
router.get("/admin/dashboard/orders/:metric", AUTH, requireEmployeeStatus(), requirePermission("reports.view"), dashboardController.getOrdersByMetric);
router.get("/admin/dashboard/inventory/:metric", AUTH, requireEmployeeStatus(), requirePermission("reports.view"), dashboardController.getInventoryByMetric);
router.get("/admin/dashboard/customers/:metric", AUTH, requireEmployeeStatus(), requirePermission("reports.view"), dashboardController.getCustomersByMetric);
router.get("/admin/dashboard/timeseries", AUTH, requireEmployeeStatus(), requirePermission("reports.view"), dashboardController.getTimeseries);

// ==================== PRICING (single source used by cart, checkout, admin) ====================
router.get("/pricing/shipping", optionalAUTH, pricingController.getShippingQuote);
router.get("/pricing/checkout", AUTH, pricingController.getCheckoutQuote);
router.get("/pricing/config", AUTH, requireEmployeeStatus(), requirePermission("settings.view"), pricingController.getShippingConfig);

// ==================== INVENTORY ====================
router.get("/inventory", AUTH, requireEmployeeStatus(), requirePermission("inventory.view"), regionalAccess, inventoryController.listInventory);
router.post("/inventory/stock-in", AUTH, requireEmployeeStatus(), requirePermission("inventory.receive"), regionalAccess, inventoryController.stockIn);
router.post("/inventory/stock-out", AUTH, requireEmployeeStatus(), requirePermission("inventory.adjust"), regionalAccess, inventoryController.stockOut);
router.post("/inventory/stock-transfer", AUTH, requireEmployeeStatus(), requirePermission("inventory.transfer"), regionalAccess, inventoryController.stockTransfer);
router.post("/inventory/stock-transfer/:id/approve", AUTH, requireEmployeeStatus(), requirePermission("inventory.transfer"), regionalAccess, inventoryController.approveStockTransfer);
router.post("/inventory/stock-transfer/:id/dispatch", AUTH, requireEmployeeStatus(), requirePermission("inventory.transfer"), regionalAccess, inventoryController.dispatchStockTransfer);
router.post("/inventory/stock-transfer/:id/receive", AUTH, requireEmployeeStatus(), requirePermission("inventory.transfer"), regionalAccess, inventoryController.receiveStockTransfer);
router.post("/inventory/stock-transfer/:id/complete", AUTH, requireEmployeeStatus(), requirePermission("inventory.transfer"), regionalAccess, inventoryController.completeStockTransfer);
router.post("/inventory/stock-adjustment", AUTH, requireEmployeeStatus(), requirePermission("inventory.adjust"), regionalAccess, inventoryController.stockAdjustment);
router.post("/inventory/reserve", AUTH, requireEmployeeStatus(), requirePermission("inventory.receive"), regionalAccess, inventoryController.reserveInventory);
router.post("/inventory/release", AUTH, requireEmployeeStatus(), requirePermission("inventory.adjust"), regionalAccess, inventoryController.releaseInventory);
router.post("/inventory/damaged", AUTH, requireEmployeeStatus(), requirePermission("inventory.adjust"), regionalAccess, inventoryController.markDamaged);
router.post("/inventory/returned", AUTH, requireEmployeeStatus(), requirePermission("inventory.receive"), regionalAccess, inventoryController.markReturned);
router.get("/inventory/movements", AUTH, requireEmployeeStatus(), requirePermission("inventory.view"), regionalAccess, inventoryController.listMovements);
router.get("/inventory/low-stock", AUTH, requireEmployeeStatus(), requirePermission("inventory.view"), regionalAccess, inventoryController.lowStockAlerts);
router.get("/inventory/reconciliation", AUTH, requireEmployeeStatus(), requirePermission("inventory.view"), regionalAccess, reconciliationController.reconciliationReport);

// ==================== REGIONAL ====================
router.get("/regions/divisions", AUTH, isEmployee, regionalController.listDivisions);
router.post("/regions/divisions", AUTH, requirePermission("employee.manage"), regionalController.createDivision);
router.put("/regions/divisions/:id", AUTH, requirePermission("employee.manage"), regionalController.updateDivision);
router.delete("/regions/divisions/:id", AUTH, requirePermission("employee.manage"), regionalController.deleteDivision);
router.get("/regions/districts", AUTH, isEmployee, regionalController.listDistricts);
router.post("/regions/districts", AUTH, requirePermission("employee.manage"), regionalController.createDistrict);
router.put("/regions/districts/:id", AUTH, requirePermission("employee.manage"), regionalController.updateDistrict);
router.delete("/regions/districts/:id", AUTH, requirePermission("employee.manage"), regionalController.deleteDistrict);
router.get("/regions/upazilas", AUTH, isEmployee, regionalController.listUpazilas);
router.post("/regions/upazilas", AUTH, requirePermission("employee.manage"), regionalController.createUpazila);
router.put("/regions/upazilas/:id", AUTH, requirePermission("employee.manage"), regionalController.updateUpazila);
router.delete("/regions/upazilas/:id", AUTH, requirePermission("employee.manage"), regionalController.deleteUpazila);
router.get("/regions/warehouses", AUTH, isEmployee, regionalController.listWarehouses);
router.get("/regions/warehouses/:id", AUTH, isEmployee, regionalController.getWarehouse);
router.get("/regions/:regionType/:regionId", AUTH, requireEmployeeStatus(), isEmployee, regionalAccess, dashboardController.getRegionalDashboard);
router.post("/regions/warehouses", AUTH, requirePermission("employee.manage"), regionalController.createWarehouse);
router.put("/regions/warehouses/:id", AUTH, requirePermission("employee.manage"), regionalController.updateWarehouse);
router.delete("/regions/warehouses/:id", AUTH, requirePermission("employee.manage"), regionalController.deleteWarehouse);
router.patch("/regions/warehouses/:id/manager", AUTH, requirePermission("employee.manage"), regionalController.assignWarehouseManager);

// ==================== EMPLOYEES ====================
// Employee reads use employee.view and are scoped by the caller's company/branch.
// Employee creation/invitations are limited to SUPER_ADMIN and BUSINESS_OWNER.
router.post("/employees/invite", AUTH, requireEmployeeStatus(), requireAnyRole("admin", "business-owner", "branch-manager"), requirePermission("employee.invite"), inviteController.createInvite);
router.post("/employees/invite/accept", optionalAUTH, inviteController.acceptInvite);
router.get("/employees/invites", AUTH, requireEmployeeStatus(), requirePermission("employee.invite"), inviteController.listInvites);
router.post("/employees/invites/:id/approve", AUTH, requireEmployeeStatus(), requirePermission("employee.manage"), inviteController.approveInvite);
router.post("/employees/invites/:id/reject", AUTH, requireEmployeeStatus(), requirePermission("employee.manage"), inviteController.rejectInvite);
router.delete("/employees/invites/:id", AUTH, requireEmployeeStatus(), requirePermission("employee.invite"), inviteController.revokeInvite);
router.get("/employees", AUTH, requireEmployeeStatus(), requirePermission("employee.view"), employeeController.listEmployees);
router.get("/employees/:id", AUTH, requireEmployeeStatus(), requirePermission("employee.manage"), employeeController.getEmployee);
router.post("/employees", AUTH, requireEmployeeStatus(), requireAnyRole("admin", "business-owner"), employeeController.createEmployee);
router.put("/employees/:id", AUTH, requireEmployeeStatus(), requirePermission(["employee.manage", "team.manage"]), employeeController.updateEmployee);
router.patch("/employees/:id/toggle-active", AUTH, requireEmployeeStatus(), requirePermission("employee.manage"), employeeController.toggleEmployee);
router.delete("/employees/:id", AUTH, requireEmployeeStatus(), requirePermission("employee.manage"), employeeController.deleteEmployee);
router.get("/employees/:id/performance", AUTH, requireEmployeeStatus(), requirePermission("employee.manage"), employeeController.employeePerformance);
router.get("/employees/:id/assignments", AUTH, requireEmployeeStatus(), requirePermission("employee.manage"), employeeController.listAssignments);
router.post("/employees/:id/assignments", AUTH, requireEmployeeStatus(), requirePermission("employee.manage"), employeeController.createAssignment);
router.delete("/employees/:id/assignments/:assignmentId", AUTH, requireEmployeeStatus(), requirePermission("employee.manage"), employeeController.endAssignment);

// ---- Employee status (active / suspended / deactivated) ----
router.patch("/employees/:id/status", AUTH, requireEmployeeStatus(), requirePermission("employee.manage"), employeeController.setEmployeeStatus);
router.post("/attendance/check-in", AUTH, requireEmployeeStatus(), hrController.checkIn);
router.post("/attendance/check-out", AUTH, requireEmployeeStatus(), hrController.checkOut);
router.get("/attendance/mine", AUTH, requireEmployeeStatus(), hrController.myAttendance);
router.get("/attendance", AUTH, requireEmployeeStatus(), requirePermission("employee.view"), hrController.listAttendance);
router.post("/attendance/policy", AUTH, requireEmployeeStatus(), hrController.setAttendancePolicy);
router.post("/leave-requests", AUTH, requireEmployeeStatus(), hrController.createLeaveRequest);
router.get("/leave-requests/mine", AUTH, requireEmployeeStatus(), hrController.myLeaveRequests);
router.get("/leave-requests", AUTH, requireEmployeeStatus(), requirePermission("employee.view"), hrController.teamLeaveRequests);
router.patch("/leave-requests/:id/review", AUTH, requireEmployeeStatus(), requirePermission("employee.view"), hrController.reviewLeaveRequest);
router.get("/leave-balances/mine", AUTH, requireEmployeeStatus(), hrController.myLeaveBalances);
router.put("/employees/:employeeId/leave-balances", AUTH, requireEmployeeStatus(), hrController.setLeaveBalance);
router.post("/payroll/generate", AUTH, requireEmployeeStatus(), hrController.generatePayroll);
router.get("/payroll/mine", AUTH, requireEmployeeStatus(), hrController.myPayslips);
router.get("/payroll", AUTH, requireEmployeeStatus(), requirePermission("finance.view"), hrController.listPayroll);
router.patch("/payroll/:id/paid", AUTH, requireEmployeeStatus(), hrController.markPayrollPaid);
router.post("/payroll/period-paid", AUTH, requireEmployeeStatus(), hrController.markPayrollPeriodPaid);
router.post("/payroll-advances", AUTH, requireEmployeeStatus(), hrController.createPayrollAdvance);
router.get("/payroll-advances/direct-reports", AUTH, requireEmployeeStatus(), hrController.payrollAdvanceDirectReports);
router.get("/payroll-advances/mine", AUTH, requireEmployeeStatus(), hrController.myPayrollAdvances);
router.get("/payroll-advances", AUTH, requireEmployeeStatus(), hrController.teamPayrollAdvances);
router.patch("/payroll-advances/:id/forward", AUTH, requireEmployeeStatus(), hrController.forwardPayrollAdvance);
router.patch("/payroll-advances/:id/review", AUTH, requireEmployeeStatus(), hrController.reviewPayrollAdvance);
router.patch("/payroll-advances/:id/pay", AUTH, requireEmployeeStatus(), hrController.payPayrollAdvance);

// ---- Employee invitation (token-based email) ----

// ---- Multi-role assignment (granular permissions from matrix) ----
router.get("/employees/:employeeId/roles", AUTH, requireEmployeeStatus(), requirePermission("employee.manage"), permissionController.getEmployeeRoles);
router.post("/employees/:employeeId/roles", AUTH, requireEmployeeStatus(), requirePermission("employee.manage"), permissionController.assignRolesToEmployee);
router.delete("/employees/:employeeId/roles", AUTH, requireEmployeeStatus(), requirePermission("employee.manage"), permissionController.revokeRolesFromEmployee);
router.get("/employees/permission-check", AUTH, requireEmployeeStatus(), requirePermission("employee.manage"), permissionController.checkEmployeePermission);

// ==================== EMPLOYEE TASKS (task handoff system) ====================
const requireTaskEmployee = requireAnyRole(...EMPLOYEE_ROLES);
router.get("/tasks", AUTH, requireEmployeeStatus(), requireTaskEmployee, employeeTaskController.listTasks);
router.get("/tasks/stats", AUTH, requireEmployeeStatus(), requireTaskEmployee, employeeTaskController.getTaskStats);
router.get("/tasks/:id", AUTH, requireEmployeeStatus(), requireTaskEmployee, employeeTaskController.getTask);
router.post("/tasks/bulk-assign", AUTH, requireEmployeeStatus(), requireTaskEmployee, requirePermission("work.assign"), employeeTaskController.bulkAssignTasks);
router.post("/tasks", AUTH, requireEmployeeStatus(), requireTaskEmployee, requirePermission("work.assign"), employeeTaskController.createTask);
router.post("/tasks/:id/submit", AUTH, requireEmployeeStatus(), requireTaskEmployee, uploadTaskAttachments, employeeTaskController.submitTask);
router.post("/tasks/:id/review", AUTH, requireEmployeeStatus(), requireTaskEmployee, employeeTaskController.reviewTask);
router.post("/tasks/:id/close", AUTH, requireEmployeeStatus(), requireTaskEmployee, employeeTaskController.closeTask);
router.patch("/tasks/:id/status", AUTH, requireEmployeeStatus(), requireTaskEmployee, employeeTaskController.updateTaskStatus);
router.patch("/tasks/:id/assign", AUTH, requireEmployeeStatus(), requireTaskEmployee, requirePermission("work.reassign"), employeeTaskController.assignTask);
router.patch("/tasks/:id/priority", AUTH, requireEmployeeStatus(), requireTaskEmployee, requirePermission("work.assign"), employeeTaskController.updateTaskPriority);
router.patch("/tasks/:id/cancel", AUTH, requireEmployeeStatus(), requireTaskEmployee, requirePermission("work.assign"), employeeTaskController.cancelTask);
router.patch("/tasks/:id/escalate", AUTH, requireEmployeeStatus(), requireTaskEmployee, requirePermission("work.escalate"), employeeTaskController.escalateTask);
router.delete("/tasks/:id", AUTH, requireEmployeeStatus(), requireTaskEmployee, requirePermission("employee.manage"), employeeTaskController.deleteTask);

// ==================== CUSTOMERS ====================
router.get("/customers", AUTH, requirePermission("customer.view"), customerController.listCustomers);
router.get("/customers/:id", AUTH, requirePermission("customer.view"), customerController.getCustomer);
router.get("/customers/:id/orders", AUTH, requirePermission("customer.view"), customerController.getCustomerOrders);
router.patch("/customers/:id/toggle-block", AUTH, requirePermission("customer.manage"), customerController.toggleCustomerBlock);
router.patch("/customers/:id/address", AUTH, requirePermission("customer.manage"), customerController.updateCustomerAddress);

// ==================== MARKETING ====================
router.get("/campaigns", AUTH, requirePermission("campaign.create"), campaignController.listCampaigns);
router.post("/campaigns", AUTH, requirePermission("campaign.create"), campaignController.createCampaign);
router.put("/campaigns/:id", AUTH, requirePermission("campaign.create"), campaignController.updateCampaign);
router.patch("/campaigns/:id/toggle-status", AUTH, requirePermission("campaign.create"), campaignController.toggleCampaignStatus);
router.delete("/campaigns/:id", AUTH, requirePermission("campaign.create"), campaignController.deleteCampaign);
router.get("/campaigns/:id/analytics", AUTH, requirePermission("campaign.create"), campaignController.campaignAnalytics);

// ==================== DIRECTIVES ====================
router.get("/directives", AUTH, directiveController.listDirectives);
router.post("/directives", AUTH, requireEmployeeStatus(), requirePermission("employee.manage"), directiveController.createDirective);
router.patch("/directives/:id/read", AUTH, directiveController.markDirectiveRead);
router.delete("/directives/:id", AUTH, requirePermission("employee.manage"), directiveController.deleteDirective);

// ==================== NOTIFICATIONS ====================
router.get("/notifications", AUTH, notificationController.listNotifications);
router.patch("/notifications/:id/read", AUTH, notificationController.markNotificationRead);
router.patch("/notifications/read-all", AUTH, notificationController.markAllNotificationsRead);
router.get("/notifications/stream", notificationsStream);

// ==================== SMS ====================
router.get("/sms/config", AUTH, requireEmployeeStatus(), requirePermission("settings.view"), smsController.getSmsConfig);
router.post("/sms/send", AUTH, requirePermission("employee.manage"), smsController.sendSms);

// ==================== EXPENSES ====================
router.get("/expense-categories", AUTH, requirePermission("expense.view"), expenseController.listExpenseCategories);
router.post("/expense-categories", AUTH, requirePermission("expense.manage"), expenseController.createExpenseCategory);
router.put("/expense-categories/:id", AUTH, requirePermission("expense.manage"), expenseController.updateExpenseCategory);
router.delete("/expense-categories/:id", AUTH, requirePermission("expense.manage"), expenseController.deactivateExpenseCategory);
router.get("/expenses", AUTH, requirePermission("expense.view"), expenseController.listExpenses);
router.post("/expenses", AUTH, requirePermission("expense.manage"), expenseController.createExpense);
router.put("/expenses/:id", AUTH, requirePermission("expense.manage"), expenseController.updateExpense);
router.delete("/expenses/:id", AUTH, requirePermission("expense.manage"), expenseController.deleteExpense);
router.patch("/expenses/:id/approve", AUTH, requirePermission("expense.manage"), expenseController.approveExpense);
router.patch("/expenses/:id/reject", AUTH, requirePermission("expense.manage"), expenseController.rejectExpense);
router.post("/expenses/:id/approve", AUTH, requirePermission("expense.manage"), expenseController.approveExpense);
router.post("/expenses/:id/reject", AUTH, requirePermission("expense.manage"), expenseController.rejectExpense);
router.get("/expenses/summary", AUTH, requirePermission("expense.view"), expenseController.expenseSummary);

// ==================== FINANCE ====================
router.get("/finance/comprehensive", AUTH, requirePermission("finance.view"), financeController.getComprehensiveFinancialReport);
router.get("/finance/sales", AUTH, requirePermission("finance.view"), financeController.getSalesReport);
router.get("/finance/outstanding-balances", AUTH, requirePermission("finance.view"), financeController.getOutstandingBalances);
router.get("/finance/warehouse-performance", AUTH, requirePermission("finance.view"), financeController.getWarehousePerformance);
router.get("/finance/inventory-valuation", AUTH, requirePermission("finance.view"), financeController.getInventoryValuationReport);
router.get("/finance/stock-movement", AUTH, requirePermission("finance.view"), financeController.getStockMovementReport);
router.get("/finance/customer-ltv", AUTH, requirePermission("finance.view"), financeController.getCustomerLTVReport);
router.get("/finance/refund-return-rate", AUTH, requirePermission("finance.view"), financeController.getRefundReturnRateReport);
router.get("/finance/tax-report", AUTH, requirePermission("finance.view"), financeController.getTaxReport);
router.patch("/finance/transactions/:id/verify", AUTH, requirePermission("finance.manage"), financeController.verifyFinancialTransaction);

// ==================== AUDIT LOGS ====================
router.get("/audit-logs", AUTH, requirePermission("audit.view"), auditLogController.listAuditLogs);

// ==================== SUPPLIER MANAGEMENT ====================
router.get("/suppliers", AUTH, requireEmployeeStatus(), requirePermission("supplier.view"), supplierController.listSuppliers);
router.get("/suppliers/:id", AUTH, requireEmployeeStatus(), requirePermission("supplier.view"), supplierController.getSupplier);
router.post("/suppliers", AUTH, requireEmployeeStatus(), requirePermission("supplier.manage"), supplierController.createSupplier);
router.put("/suppliers/:id", AUTH, requireEmployeeStatus(), requirePermission("supplier.manage"), supplierController.updateSupplier);
router.delete("/suppliers/:id", AUTH, requirePermission("supplier.manage"), supplierController.deleteSupplier);
router.get("/suppliers/:id/purchase-history", AUTH, requireEmployeeStatus(), requirePermission("supplier.view"), supplierController.supplierPurchaseHistory);
router.post("/suppliers/:id/payments", AUTH, requireEmployeeStatus(), requirePermission("supplier.manage"), supplierController.recordSupplierPayment);
router.get("/suppliers/:id/outstanding", AUTH, requireEmployeeStatus(), requirePermission("supplier.view"), supplierController.getSupplierOutstanding);

// ==================== PURCHASE REQUEST ====================
router.get("/purchase-requests/delegates", AUTH, requireEmployeeStatus(), purchaseRequestController.getPurchaseApprovalDelegates);
router.put("/purchase-requests/delegates", AUTH, requireEmployeeStatus(), purchaseRequestController.setPurchaseApprovalDelegates);
router.post("/purchase-requests/maintenance/flag-invalid", AUTH, requireEmployeeStatus(), purchaseRequestController.flagInvalidPurchaseRequests);
router.get("/purchase-requests", AUTH, requireEmployeeStatus(), purchaseRequestController.listPurchaseRequests);
router.get("/purchase-requests/:id", AUTH, requireEmployeeStatus(), purchaseRequestController.getPurchaseRequest);
router.post("/purchase-requests", AUTH, requireEmployeeStatus(), requirePermission("purchase.create"), purchaseRequestController.createPurchaseRequest);
router.patch("/purchase-requests/:id", AUTH, requireEmployeeStatus(), requirePermission("purchase.create"), purchaseRequestController.updatePurchaseRequest);
router.post("/purchase-requests/:id/submit", AUTH, requireEmployeeStatus(), requirePermission("purchase.create"), purchaseRequestController.submitPurchaseRequest);
router.post("/purchase-requests/:id/approve", AUTH, requireEmployeeStatus(), purchaseRequestController.approvePurchaseRequest);
router.post("/purchase-requests/:id/reject", AUTH, requireEmployeeStatus(), purchaseRequestController.rejectPurchaseRequest);
router.delete("/purchase-requests/:id", AUTH, requirePermission("purchase.create"), purchaseRequestController.deletePurchaseRequest);

// ==================== PURCHASE ORDER ====================
router.get("/purchase-orders", AUTH, requireEmployeeStatus(), requirePermission("purchase.view"), purchaseOrderController.listPurchaseOrders);
router.get("/purchase-orders/:id", AUTH, requireEmployeeStatus(), requirePermission("purchase.view"), purchaseOrderController.getPurchaseOrder);
router.post("/purchase-orders", AUTH, requireEmployeeStatus(), requirePermission("purchase.create"), purchaseOrderController.createPurchaseOrder);
router.patch("/purchase-orders/:id", AUTH, requireEmployeeStatus(), requirePermission("purchase.create"), purchaseOrderController.updatePurchaseOrder);
router.post("/purchase-orders/:id/submit", AUTH, requireEmployeeStatus(), requirePermission("purchase.create"), purchaseOrderController.submitPurchaseOrder);
router.post("/purchase-orders/:id/approve", AUTH, requireEmployeeStatus(), requirePermission("purchase.approve"), purchaseOrderController.approvePurchaseOrder);
router.post("/purchase-orders/:id/reject", AUTH, requireEmployeeStatus(), requirePermission("purchase.approve"), purchaseOrderController.rejectPurchaseOrder);
router.post("/purchase-orders/:id/cancel", AUTH, requireEmployeeStatus(), requirePermission("purchase.create"), purchaseOrderController.cancelPurchaseOrder);
router.post("/purchase-orders/:id/send", AUTH, requireEmployeeStatus(), requirePermission("purchase.create"), purchaseOrderController.sendPurchaseOrder);
router.post("/purchase-orders/:id/receive", AUTH, requireEmployeeStatus(), requirePermission("inventory.receive"), purchaseOrderController.receivePurchaseOrder);
router.delete("/purchase-orders/:id", AUTH, requirePermission("purchase.create"), purchaseOrderController.deletePurchaseOrder);
router.get("/purchase-orders/analytics", AUTH, requirePermission("purchase.view"), purchaseOrderController.purchaseOrderAnalytics);

// ==================== MANUFACTURING / PRODUCTION ====================
router.get("/production/boms", AUTH, requireEmployeeStatus(), requirePermission("production.view"), productionController.listBoms);
router.post("/production/boms", AUTH, requireEmployeeStatus(), requirePermission("production.manage"), productionController.createBom);
router.get("/production/boms/:id", AUTH, requireEmployeeStatus(), requirePermission("production.view"), productionController.getBom);
router.get("/production/orders", AUTH, requireEmployeeStatus(), requirePermission("production.view"), productionController.listProductionOrders);
router.post("/production/orders", AUTH, requireEmployeeStatus(), requirePermission("production.manage"), productionController.createProductionOrder);
router.get("/production/orders/:id", AUTH, requireEmployeeStatus(), requirePermission("production.view"), productionController.getProductionOrder);
router.post("/production/orders/:id/reserve-materials", AUTH, requireEmployeeStatus(), requirePermission("production.manage"), productionController.reserveMaterials);
router.post("/production/orders/:id/consume-materials", AUTH, requireEmployeeStatus(), requirePermission("production.execute"), productionController.consumeMaterials);
router.post("/production/orders/:id/complete", AUTH, requireEmployeeStatus(), requirePermission("production.execute"), productionController.completeProduction);
router.post("/production/orders/:id/cancel", AUTH, requireEmployeeStatus(), requirePermission("production.manage"), productionController.cancelProductionOrder);
router.get("/production/analytics", AUTH, requireEmployeeStatus(), requirePermission("production.view"), productionController.productionAnalytics);

// ==================== GOODS RECEIVED NOTE (GRN) ====================
router.get("/grns", AUTH, requireEmployeeStatus(), requirePermission("inventory.view"), goodsReceivedNoteController.listGRNs);
router.get("/grns/receivable-purchase-orders", AUTH, requireEmployeeStatus(), requirePermission("inventory.receive"), goodsReceivedNoteController.listReceivablePurchaseOrders);
router.get("/grns/:id", AUTH, requireEmployeeStatus(), requirePermission("inventory.view"), goodsReceivedNoteController.getGRN);
router.post("/grns", AUTH, requireEmployeeStatus(), requirePermission("inventory.receive"), goodsReceivedNoteController.createGRN);
router.patch("/grns/:id/quality-inspection", AUTH, requireEmployeeStatus(), requirePermission("inventory.receive"), goodsReceivedNoteController.updateGRNQualityInspection);
router.post("/grns/:id/cancel", AUTH, requireEmployeeStatus(), requirePermission("inventory.receive"), goodsReceivedNoteController.cancelGRN);
router.delete("/grns/:id", AUTH, requirePermission("inventory.receive"), goodsReceivedNoteController.deleteGRN);
router.get("/grns/analytics", AUTH, requireEmployeeStatus(), requirePermission("inventory.view"), goodsReceivedNoteController.grnAnalytics);

// ==================== SUPPLIER PAYMENT ====================
router.get("/supplier-payments", AUTH, requirePermission("supplier.manage"), supplierPaymentController.listSupplierPayments);
router.post("/supplier-payments", AUTH, requirePermission("supplier.manage"), supplierPaymentController.createSupplierPayment);
router.get("/supplier-payments/:id", AUTH, requirePermission("supplier.manage"), supplierPaymentController.getSupplierPayment);
router.put("/supplier-payments/:id", AUTH, requirePermission("supplier.manage"), supplierPaymentController.updateSupplierPayment);
router.get("/supplier-payments/summary", AUTH, requirePermission("supplier.manage"), supplierPaymentController.supplierPaymentSummary);

// ==================== COURIER PROVIDERS ====================
router.get("/couriers", AUTH, requirePermission("supplier.view"), courierController.listCourierProviders);
router.get("/couriers/:id", AUTH, requirePermission("supplier.view"), courierController.getCourierProvider);
router.post("/couriers", AUTH, requirePermission("supplier.manage"), courierController.createCourierProvider);
router.put("/couriers/:id", AUTH, requirePermission("supplier.manage"), courierController.updateCourierProvider);
router.delete("/couriers/:id", AUTH, requirePermission("supplier.manage"), courierController.deleteCourierProvider);
router.get("/couriers/:id/config", AUTH, requirePermission("supplier.view"), courierController.getCourierConfig);

// ==================== SHIPMENTS ====================
router.get("/shipments/ready-orders", AUTH, requireEmployeeStatus(), requirePermission("shipment.assign"), shipmentController.listReadyShipmentOrders);
router.post("/shipments/bulk", AUTH, requireEmployeeStatus(), requirePermission("shipment.assign"), shipmentController.createShipmentsBulk);
router.get("/shipments/customer-contact", AUTH, requireEmployeeStatus(), requirePermission("shipment.view"), shipmentController.listCustomerContactFollowUps);
router.post("/shipments/:id/customer-contact", AUTH, requireEmployeeStatus(), requirePermission("shipment.track"), shipmentController.recordCustomerContact);
router.get("/shipments", AUTH, requireEmployeeStatus(), requirePermission("shipment.view"), shipmentController.listShipments);
router.get("/shipments/:id", AUTH, requireEmployeeStatus(), requirePermission("shipment.view"), shipmentController.getShipment);
router.post("/shipments", AUTH, requireEmployeeStatus(), requirePermission("shipment.assign"), shipmentController.createShipment);
router.patch("/shipments/:id/status", AUTH, requireEmployeeStatus(), requirePermission("shipment.track"), shipmentController.updateShipmentStatus);
router.post("/shipments/:id/delivery-attempt", AUTH, requireEmployeeStatus(), requirePermission("shipment.track"), shipmentController.recordDeliveryAttempt);
router.post("/shipments/:id/cod-collect", AUTH, requireEmployeeStatus(), requirePermission("cod.view"), shipmentController.recordCODCollection);
router.post("/shipments/:id/settle-cod", AUTH, requireEmployeeStatus(), requirePermission("cod.settle"), shipmentController.settleCOD);
router.post("/shipments/:id/cancel", AUTH, requireEmployeeStatus(), requirePermission("shipment.track"), shipmentController.cancelShipment);
router.get("/shipments/analytics", AUTH, requirePermission("shipment.view"), shipmentController.getShipmentAnalytics);

// Customer-facing public tracking (no auth required - tracked by shipment number)
router.get("/track/:trackingNumber", optionalAUTH, shipmentController.getShipment);

// ==================== WEBRTC VIDEO CALLING ====================
router.post("/webrtc/calls", AUTH, webrtcController.createCall);
router.get("/webrtc/calls/:id", AUTH, webrtcController.getCall);
router.post("/webrtc/calls/:id/offer", AUTH, webrtcController.setOffer);
router.post("/webrtc/calls/:id/answer", AUTH, webrtcController.setAnswer);
router.post("/webrtc/calls/:id/ice-candidate", AUTH, webrtcController.addIceCandidate);
router.patch("/webrtc/calls/:id/status", AUTH, webrtcController.setCallStatus);
router.get("/webrtc/calls", AUTH, webrtcController.listCalls);

// ==================== COMPANY & ENTERPRISE CONFIGURATION ====================
router.get("/companies", AUTH, requirePermission(["employee.manage", "company.view"]), companyController.listCompanies);
router.get("/companies/:id", AUTH, requirePermission(["employee.manage", "company.view"]), companyController.getCompany);
router.post("/companies", AUTH, requirePermission(["employee.manage", "settings.manage"]), companyController.createCompany);
router.put("/companies/:id", AUTH, requirePermission(["employee.manage", "settings.manage"]), companyController.updateCompany);
router.delete("/companies/:id", AUTH, requirePermission(["employee.manage", "settings.manage"]), companyController.deleteCompany);
router.patch("/companies/:id/toggle-active", AUTH, requirePermission(["employee.manage", "settings.manage"]), companyController.toggleCompany);

// Branches
router.get("/branches", AUTH, requirePermission(["employee.manage", "branch.view"]), companyController.listBranches);
router.get("/branches/:id", AUTH, requirePermission(["employee.manage", "branch.view"]), companyController.getBranch);
router.post("/branches", AUTH, requirePermission(["employee.manage", "settings.manage"]), companyController.createBranch);
router.put("/branches/:id", AUTH, requirePermission(["employee.manage", "settings.manage"]), companyController.updateBranch);
router.delete("/branches/:id", AUTH, requirePermission(["employee.manage", "settings.manage"]), companyController.deleteBranch);
router.patch("/branches/:id/manager", AUTH, requirePermission(["employee.manage", "settings.manage"]), companyController.assignBranchManager);

// Departments
router.get("/departments", AUTH, requirePermission("employee.manage"), companyController.listDepartments);
router.get("/departments/:id", AUTH, requirePermission("employee.manage"), companyController.getDepartment);
router.post("/departments", AUTH, requirePermission("employee.manage"), companyController.createDepartment);
router.put("/departments/:id", AUTH, requirePermission("employee.manage"), companyController.updateDepartment);
router.delete("/departments/:id", AUTH, requirePermission("employee.manage"), companyController.deleteDepartment);

// Currencies
router.get("/currencies", AUTH, requirePermission(["employee.manage", "company.view"]), companyController.listCurrencies);
router.post("/currencies", AUTH, requirePermission(["employee.manage", "settings.manage"]), companyController.createCurrency);
router.put("/currencies/:id", AUTH, requirePermission(["employee.manage", "settings.manage"]), companyController.updateCurrency);
router.delete("/currencies/:id", AUTH, requirePermission(["employee.manage", "settings.manage"]), companyController.deleteCurrency);

// Taxes
router.get("/taxes", AUTH, requirePermission(["employee.manage", "company.view"]), companyController.listTaxes);
router.post("/taxes", AUTH, requirePermission(["employee.manage", "settings.manage"]), companyController.createTax);
router.put("/taxes/:id", AUTH, requirePermission(["employee.manage", "settings.manage"]), companyController.updateTax);
router.delete("/taxes/:id", AUTH, requirePermission(["employee.manage", "settings.manage"]), companyController.deleteTax);

// Countries
router.get("/countries", AUTH, requirePermission(["employee.manage", "company.view"]), companyController.listCountries);
router.post("/countries", AUTH, requirePermission(["employee.manage", "settings.manage"]), companyController.createCountry);
router.put("/countries/:id", AUTH, requirePermission(["employee.manage", "settings.manage"]), companyController.updateCountry);
router.delete("/countries/:id", AUTH, requirePermission(["employee.manage", "settings.manage"]), companyController.deleteCountry);

// System Settings
router.get("/settings", AUTH, requirePermission("settings.view"), companyController.listSettings);
router.get("/settings/:companyId/:key", AUTH, requirePermission("settings.view"), companyController.getSetting);
router.post("/settings", AUTH, requirePermission("settings.manage"), companyController.createSetting);
router.put("/settings/:id", AUTH, requirePermission("settings.manage"), companyController.updateSetting);
router.delete("/settings/:id", AUTH, requirePermission("settings.manage"), companyController.deleteSetting);
router.get("/settings/defaults", AUTH, requirePermission("settings.view"), companyController.listSettingDefaults);
router.post("/settings/:companyId/ensure-defaults", AUTH, requirePermission("settings.manage"), companyController.ensureCompanyDefaults);

// ==================== PERMISSION & GRANULAR ROLE MANAGEMENT ====================
router.post("/permissions/seed", AUTH, requirePermission("employee.manage"), permissionController.seedPermissions);
router.get("/permissions", AUTH, requirePermission("employee.manage"), permissionController.listPermissions);
router.post("/permissions", AUTH, requirePermission("employee.manage"), permissionController.createPermission);
router.put("/permissions/:id", AUTH, requirePermission("employee.manage"), permissionController.updatePermission);
router.delete("/permissions/:id", AUTH, requirePermission("employee.manage"), permissionController.deletePermission);

router.get("/granular-roles", AUTH, requirePermission("employee.manage"), permissionController.listGranularRoles);
router.post("/granular-roles", AUTH, requirePermission("employee.manage"), permissionController.createGranularRole);
router.put("/granular-roles/:id", AUTH, requirePermission("employee.manage"), permissionController.updateGranularRole);
router.delete("/granular-roles/:id", AUTH, requirePermission("employee.manage"), permissionController.deleteGranularRole);

// Employee role assignment (single definition - lines above use requirePermission)
router.get("/employees/:employeeId/roles", AUTH, requireEmployeeStatus(), requirePermission("employee.manage"), permissionController.getEmployeeRoles);
router.post("/employees/:employeeId/roles", AUTH, requireEmployeeStatus(), requirePermission("employee.manage"), permissionController.assignRolesToEmployee);
router.delete("/employees/:employeeId/roles", AUTH, requireEmployeeStatus(), requirePermission("employee.manage"), permissionController.revokeRolesFromEmployee);
router.get("/employees/permission-check", AUTH, requireEmployeeStatus(), requirePermission("employee.manage"), permissionController.checkEmployeePermission);

// ==================== STOCK VALUATION ====================
router.get("/inventory/valuation/product/:productId/warehouse/:warehouseId", AUTH, requireEmployeeStatus(), requirePermission("inventory.view"), stockValuationController.getInventoryValuation);
router.get("/inventory/valuation/warehouse/:warehouseId", AUTH, requireEmployeeStatus(), requirePermission("inventory.view"), stockValuationController.getWarehouseValuation);
router.get("/inventory/valuation/company", AUTH, requireEmployeeStatus(), requirePermission("inventory.view"), stockValuationController.getCompanyValuation);
router.get("/inventory/valuation/low-stock/warehouse/:warehouseId", AUTH, requireEmployeeStatus(), requirePermission("inventory.view"), stockValuationController.getLowStockValuation);

// ==================== PURCHASE ORDER PDF ====================
router.get("/purchase-orders/:id/pdf", AUTH, requireEmployeeStatus(), requirePermission("purchase.view"), poPdfController.downloadPOPdf);

// ==================== SUPPLIER PRODUCT CATALOG ====================
router.get("/supplier-catalogs", AUTH, requirePermission("supplier.view"), supplierProductCatalogController.listSupplierCatalogs);
router.get("/supplier-catalogs/:id", AUTH, requirePermission("supplier.view"), supplierProductCatalogController.getSupplierCatalog);
router.post("/supplier-catalogs", AUTH, requirePermission("supplier.manage"), supplierProductCatalogController.createSupplierCatalog);
router.put("/supplier-catalogs/:id", AUTH, requirePermission("supplier.manage"), supplierProductCatalogController.updateSupplierCatalog);
router.get("/products/:productId/supplier-costs", AUTH, requirePermission("supplier.view"), supplierProductCatalogController.getSupplierProductCosts);

// ==================== SUPPLIER INVOICES ====================
router.get("/supplier-invoices", AUTH, requirePermission("supplier.view"), supplierInvoiceController.listSupplierInvoices);
router.get("/supplier-invoices/:id", AUTH, requirePermission("supplier.view"), supplierInvoiceController.getSupplierInvoice);
router.post("/supplier-invoices", AUTH, requireEmployeeStatus(), requirePermission("purchase.create"), supplierInvoiceController.createSupplierInvoice);
router.put("/supplier-invoices/:id", AUTH, requirePermission("supplier.manage"), supplierInvoiceController.updateSupplierInvoice);
router.delete("/supplier-invoices/:id", AUTH, requirePermission("supplier.manage"), supplierInvoiceController.deleteSupplierInvoice);
router.post("/supplier-invoices/:id/payment", AUTH, requireEmployeeStatus(), requirePermission("supplier.manage"), supplierInvoiceController.recordSupplierInvoicePayment);
router.post("/supplier-invoices/:id/approve", AUTH, requirePermission("supplier.manage"), supplierInvoiceController.approveSupplierInvoice);
router.post("/supplier-invoices/:id/reject", AUTH, requirePermission("supplier.manage"), supplierInvoiceController.rejectSupplierInvoice);
router.get("/supplier-invoices/summary", AUTH, requirePermission("supplier.view"), supplierInvoiceController.getSupplierInvoiceSummary);

// ==================== CUSTOMER GROUPS ====================
router.get("/customer-groups", AUTH, requirePermission("customer.manage"), customerGroupController.listCustomerGroups);
router.post("/customer-groups", AUTH, requirePermission("customer.manage"), customerGroupController.createCustomerGroup);
router.put("/customer-groups/:id", AUTH, requirePermission("customer.manage"), customerGroupController.updateCustomerGroup);
router.delete("/customer-groups/:id", AUTH, requirePermission("customer.manage"), customerGroupController.deleteCustomerGroup);

// ==================== SHIPPING ZONES ====================
router.get("/shipping-zones", AUTH, requirePermission("employee.manage"), shippingZoneController.listShippingZones);
router.post("/shipping-zones", AUTH, requirePermission("employee.manage"), shippingZoneController.createShippingZone);
router.put("/shipping-zones/:id", AUTH, requirePermission("employee.manage"), shippingZoneController.updateShippingZone);
router.delete("/shipping-zones/:id", AUTH, requirePermission("employee.manage"), shippingZoneController.deleteShippingZone);

// ==================== CHART OF ACCOUNTS ====================
router.get("/chart-of-accounts", AUTH, requirePermission("finance.view"), accountingController.listChartOfAccounts);
router.post("/chart-of-accounts", AUTH, requirePermission("finance.manage"), accountingController.createChartOfAccount);
router.put("/chart-of-accounts/:id", AUTH, requirePermission("finance.manage"), accountingController.updateChartOfAccount);
router.delete("/chart-of-accounts/:id", AUTH, requirePermission("finance.manage"), accountingController.deleteChartOfAccount);

// ==================== JOURNAL ENTRIES ====================
router.get("/journal-entries", AUTH, requirePermission("finance.manage"), accountingController.listJournalEntries);
router.post("/journal-entries", AUTH, requirePermission("finance.manage"), accountingController.createJournalEntry);
router.patch("/journal-entries/:id/approve", AUTH, requirePermission("finance.manage"), accountingController.approveJournalEntry);
router.patch("/journal-entries/:id/submit", AUTH, requirePermission("finance.manage"), accountingController.submitJournalEntry);
router.patch("/journal-entries/:id/post", AUTH, requirePermission("finance.manage"), accountingController.postJournalEntry);
router.get("/general-ledger", AUTH, requirePermission("finance.view"), accountingController.getGeneralLedger);
router.get("/reports/profit-and-loss", AUTH, requirePermission("finance.view"), accountingController.getProfitAndLoss);
router.get("/reports/balance-sheet", AUTH, requirePermission("finance.view"), accountingController.getBalanceSheet);

// ==================== ACCOUNTING PERIODS (open / close / reopen) ====================
router.get("/accounting-periods", AUTH, requirePermission("finance.view"), accountingPeriodController.listAccountingPeriods);
router.get("/accounting-periods/:id", AUTH, requirePermission("finance.view"), accountingPeriodController.getAccountingPeriod);
router.post("/accounting-periods", AUTH, requirePermission("finance.manage"), accountingPeriodController.createAccountingPeriod);
router.patch("/accounting-periods/:id/close", AUTH, requirePermission("finance.manage"), accountingPeriodController.closeAccountingPeriod);
router.patch("/accounting-periods/:id/reopen", AUTH, requirePermission("finance.manage"), accountingPeriodController.reopenAccountingPeriod);
router.get("/accounting-periods/analytics", AUTH, requirePermission("finance.view"), accountingPeriodController.accountingPeriodAnalytics);

// ==================== SUPPORT TICKETS ====================
router.get("/customer-support/tickets", AUTH, supportTicketController.listCustomerSupportTickets);
router.post("/customer-support/tickets", AUTH, supportTicketController.createCustomerHandoff);
router.get("/customer-support/tickets/:id", AUTH, supportTicketController.getCustomerSupportTicket);
router.post("/customer-support/tickets/:id/messages", AUTH, supportTicketController.addCustomerSupportMessage);
router.post("/customer-support/calls", AUTH, isCustomer, supportCallStartLimiter, supportCallController.createCustomerCall);
router.get("/customer-support/calls/:id", AUTH, isCustomer, supportCallController.getCustomerCall);
router.post("/customer-support/calls/:id/offer", AUTH, isCustomer, supportCallController.submitCustomerOffer);
router.post("/customer-support/calls/:id/ice-candidate", AUTH, isCustomer, supportCallController.submitCustomerIceCandidate);
router.post("/customer-support/calls/:id/gemini-session", AUTH, isCustomer, voiceSessionLimiter, supportCallController.getGeminiLiveSession);
router.post("/customer-support/calls/:id/transcript", AUTH, isCustomer, voiceTranscriptLimiter, supportCallController.saveVoiceTranscript);
router.post("/customer-support/calls/:id/handoff", AUTH, isCustomer, supportCallController.handoffVoiceCall);
router.patch("/customer-support/calls/:id/end", AUTH, isCustomer, supportCallController.endCustomerCall);
router.get("/staff/support-calls/presence", AUTH, requireEmployeeStatus(), requirePermission("ticket.view"), supportCallController.getPresence);
router.put("/staff/support-calls/presence", AUTH, requireEmployeeStatus(), requirePermission("ticket.view"), supportCallController.setPresence);
router.get("/staff/support-calls/incoming", AUTH, requireEmployeeStatus(), requirePermission("ticket.view"), supportCallController.getIncomingCalls);
router.get("/staff/support-calls/:id", AUTH, requireEmployeeStatus(), requirePermission("ticket.view"), supportCallController.getAgentCall);
router.patch("/staff/support-calls/:id/accept", AUTH, requireEmployeeStatus(), requirePermission("ticket.view"), supportCallController.acceptCall);
router.post("/staff/support-calls/:id/answer", AUTH, requireEmployeeStatus(), requirePermission("ticket.view"), supportCallController.submitAgentAnswer);
router.post("/staff/support-calls/:id/ice-candidate", AUTH, requireEmployeeStatus(), requirePermission("ticket.view"), supportCallController.submitAgentIceCandidate);
router.patch("/staff/support-calls/:id/end", AUTH, requireEmployeeStatus(), requirePermission("ticket.view"), supportCallController.endAgentCall);
router.get("/support-tickets", AUTH, requirePermission("ticket.view"), supportTicketController.listSupportTickets);
router.post("/support-tickets", AUTH, requirePermission("ticket.manage"), supportTicketController.createSupportTicket);
router.get("/support-tickets/:id", AUTH, requirePermission("ticket.view"), supportTicketController.getSupportTicket);
router.put("/support-tickets/:id", AUTH, requirePermission("ticket.manage"), supportTicketController.updateSupportTicket);
router.delete("/support-tickets/:id", AUTH, requirePermission("ticket.manage"), supportTicketController.deleteSupportTicket);
router.patch("/support-tickets/:id/assign", AUTH, requirePermission("ticket.manage"), supportTicketController.assignSupportTicket);
router.post("/support-tickets/:id/internal-notes", AUTH, requirePermission("ticket.manage"), supportTicketController.addInternalNote);
router.post("/support-tickets/:id/customer-notes", AUTH, requirePermission("ticket.view"), supportTicketController.addCustomerNote);
router.post("/support-tickets/:id/contact", AUTH, requirePermission("ticket.view"), supportTicketController.initiateCustomerContact);

// ==================== CUSTOMER TASKS ====================
router.get("/customer-tasks", AUTH, requirePermission("customer.view"), customerTaskController.listCustomerTasks);
router.post("/customer-tasks", AUTH, requirePermission("customer.manage"), customerTaskController.createCustomerTask);
router.get("/customer-tasks/:id", AUTH, requirePermission("customer.view"), customerTaskController.getCustomerTask);
router.put("/customer-tasks/:id", AUTH, requirePermission("customer.manage"), customerTaskController.updateCustomerTask);
router.delete("/customer-tasks/:id", AUTH, requirePermission("customer.manage"), customerTaskController.deleteCustomerTask);
router.patch("/customer-tasks/:id/complete", AUTH, requirePermission("customer.view"), customerTaskController.markCustomerTaskCompleted);

// ==================== CASH & BANK ACCOUNTS ====================
router.get("/cash-bank-accounts", AUTH, requirePermission("finance.view"), cashBankAccountController.listCashBankAccounts);
router.post("/cash-bank-accounts", AUTH, requirePermission("finance.manage"), cashBankAccountController.createCashBankAccount);
router.put("/cash-bank-accounts/:id", AUTH, requirePermission("finance.manage"), cashBankAccountController.updateCashBankAccount);
router.delete("/cash-bank-accounts/:id", AUTH, requirePermission("finance.manage"), cashBankAccountController.deleteCashBankAccount);

// ==================== CITIES ====================
router.get("/cities", AUTH, cityController.listCities);
router.post("/cities", AUTH, requirePermission("employee.manage"), cityController.createCity);
router.put("/cities/:id", AUTH, requirePermission("employee.manage"), cityController.updateCity);
router.delete("/cities/:id", AUTH, requirePermission("employee.manage"), cityController.deleteCity);

// ==================== DELIVERY ZONES ====================
router.get("/delivery-zones", AUTH, requirePermission("employee.manage"), deliveryZoneController.listDeliveryZones);
router.post("/delivery-zones", AUTH, requirePermission("employee.manage"), deliveryZoneController.createDeliveryZone);
router.put("/delivery-zones/:id", AUTH, requirePermission("employee.manage"), deliveryZoneController.updateDeliveryZone);
router.delete("/delivery-zones/:id", AUTH, requirePermission("employee.manage"), deliveryZoneController.deleteDeliveryZone);

// ==================== WHOLESALE PRICING ====================
router.get("/wholesale-pricing", AUTH, requirePermission("product.view"), wholesalePricingController.listWholesalePricing);
router.post("/wholesale-pricing", AUTH, requirePermission("product.edit"), wholesalePricingController.createWholesalePricing);
router.put("/wholesale-pricing/:id", AUTH, requirePermission("product.edit"), wholesalePricingController.updateWholesalePricing);
router.delete("/wholesale-pricing/:id", AUTH, requirePermission("product.edit"), wholesalePricingController.deleteWholesalePricing);
router.patch("/customers/:customerId/credit-profile", AUTH, requirePermission("customer.manage"), wholesalePricingController.setCustomerCreditProfile);
router.post("/credit-orders/:orderId/settle", AUTH, requirePermission("finance.manage"), wholesalePricingController.recordCustomerCreditPayment);

// ==================== PICKING INSTRUCTIONS ====================
router.get("/picking-instructions", AUTH, requireEmployeeStatus(), requirePermission("inventory.transfer"), pickingInstructionController.listPickingInstructions);
router.post("/picking-instructions", AUTH, requireEmployeeStatus(), requirePermission("inventory.transfer"), pickingInstructionController.createPickingInstruction);
router.post("/picking-instructions/:id/scan", AUTH, requireEmployeeStatus(), requirePermission("inventory.transfer"), pickingInstructionController.scanPickingInstruction);
router.get("/picking-instructions/:id", AUTH, requireEmployeeStatus(), requirePermission("inventory.transfer"), pickingInstructionController.getPickingInstruction);
router.put("/picking-instructions/:id", AUTH, requireEmployeeStatus(), requirePermission("inventory.transfer"), pickingInstructionController.updatePickingInstruction);
router.delete("/picking-instructions/:id", AUTH, requireEmployeeStatus(), requirePermission("inventory.transfer"), pickingInstructionController.deletePickingInstruction);

// ==================== BUSINESS INTELLIGENCE & ANALYTICS ====================
router.get("/bi/return-rate", AUTH, requirePermission("reports.view"), biController.getReturnRate);
router.get("/bi/customer-retention", AUTH, requirePermission("reports.view"), biController.getCustomerRetentionRate);
router.get("/bi/repeat-purchase-rate", AUTH, requirePermission("reports.view"), biController.getRepeatPurchaseRate);
router.get("/bi/inventory-turnover", AUTH, requirePermission("reports.view"), biController.getInventoryTurnover);
router.get("/bi/stock-aging", AUTH, requirePermission("reports.view"), biController.getStockAging);
router.get("/bi/supplier-performance", AUTH, requirePermission("reports.view"), biController.getSupplierPerformance);
router.get("/bi/delivery-performance", AUTH, requirePermission("reports.view"), biController.getDeliveryPerformance);
router.get("/bi/branch-performance", AUTH, requirePermission("reports.view"), biController.getBranchPerformance);

// ==================== DATE COMPARISON ANALYTICS ====================
router.get("/analytics/comparison", AUTH, requirePermission("reports.view"), comparisonAnalyticsController.getComparisonAnalytics);
router.get("/analytics/comparison/all", AUTH, requirePermission("reports.view"), comparisonAnalyticsController.getMultipleComparisonAnalytics);

// ==================== GEOGRAPHY (international, configurable) ====================
router.get("/geography/countries", AUTH, requirePermission("geography.view"), geographyController.listCountries);
router.get("/geography/countries/:id", AUTH, requirePermission("geography.view"), geographyController.getCountry);
router.post("/geography/countries", AUTH, requirePermission("geography.manage"), geographyController.createCountry);
router.put("/geography/countries/:id", AUTH, requirePermission("geography.manage"), geographyController.updateCountry);
router.delete("/geography/countries/:id", AUTH, requirePermission("geography.manage"), geographyController.deleteCountry);

router.get("/geography/levels", AUTH, requirePermission("geography.view"), geographyController.listLevels);
router.post("/geography/levels", AUTH, requirePermission("geography.manage"), geographyController.createLevel);
router.put("/geography/levels/:id", AUTH, requirePermission("geography.manage"), geographyController.updateLevel);
router.delete("/geography/levels/:id", AUTH, requirePermission("geography.manage"), geographyController.deleteLevel);

router.get("/geography/units", AUTH, requirePermission("geography.view"), geographyController.listUnits);
router.get("/geography/units/:id", AUTH, requirePermission("geography.view"), geographyController.getUnit);
router.post("/geography/units", AUTH, requirePermission("geography.manage"), geographyController.createUnit);
router.put("/geography/units/:id", AUTH, requirePermission("geography.manage"), geographyController.updateUnit);
router.delete("/geography/units/:id", AUTH, requirePermission("geography.manage"), geographyController.deleteUnit);

router.get("/geography/tree/:countryId", AUTH, requirePermission("geography.view"), geographyController.getTree);
router.get("/geography/address-format/:countryId", AUTH, requirePermission("geography.view"), geographyController.getAddressFormat);

// Health check (no auth, no database) — for keep-alive monitors and load balancers
router.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
});

export default router;
