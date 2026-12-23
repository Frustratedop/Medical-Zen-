async (page) => {
  const reactPath = "/node_modules/.vite/deps/react.js?v=b502bd72";
  const pageErrors = [];
  page.on("pageerror", (err) => pageErrors.push({ url: page.url(), message: String(err) }));

  // Intercept emulator endpoints inside audit browser only so offline emulator logs do not block
  await page.route("http://127.0.0.1:8080/**", (route) => route.abort());
  await page.route("http://127.0.0.1:9099/**", (route) => route.abort());
  await page.route("http://127.0.0.1:5001/**", (route) => route.abort());

  // Mock firebaseAuth.tsx in browser audit session only
  await page.route("**/src/services/firebaseAuth.tsx*", async (route) => {
    const body = `
      import React from "${reactPath}";
      const { createContext, useContext, useState } = React; const Ctx = createContext(null);
      const mockUser = {
        uid: "qa_owner_1",
        email: "qa.owner@medicalzen.in",
        emailVerified: true,
        displayName: "QA Pharmacy Owner",
        isAnonymous: false,
        providerData: [{ providerId: "google.com", email: "qa.owner@medicalzen.in" }],
        getIdToken: async () => "qa-token",
        reload: async () => {}
      };
      export const FirebaseAuthProvider = ({ children }) => {
        const [firebaseUser, setFirebaseUser] = useState(mockUser);
        const value = {
          firebaseUser,
          authReady: true,
          authBusy: false,
          authError: null,
          authErrorCode: null,
          authNotice: null,
          signIn: async () => firebaseUser,
          signInWithEmail: async () => null,
          signUpWithEmail: async () => null,
          sendPasswordReset: async () => true,
          verifyResetCode: async () => null,
          confirmPasswordReset: async () => true,
          verifyEmailActionCode: async () => true,
          resendVerification: async () => true,
          refreshEmailVerification: async () => true,
          linkGoogleAccount: async () => true,
          linkPasswordAccount: async () => true,
          signOut: async () => setFirebaseUser(null),
          clearAuthError: () => {},
          clearAuthNotice: () => {}
        };
        return React.createElement(Ctx.Provider, { value }, children);
      };
      export const useFirebaseAuth = () => useContext(Ctx);
    `;
    await route.fulfill({ status: 200, contentType: "application/javascript", body });
  });

  // Mock store.tsx in browser audit session only with stateful QA pharmacy fixtures
  await page.route("**/src/services/store.tsx*", async (route) => {
    const body = `
      import React from "${reactPath}";
      const { createContext, useContext, useState } = React; const Ctx = createContext(null);
      const nowIso = new Date().toISOString();
      const soonIso = new Date(Date.now() + 12 * 86400000).toISOString().slice(0, 10);
      const expiredIso = new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10);
      const futureIso = new Date(Date.now() + 240 * 86400000).toISOString().slice(0, 10);

      const defaultBranches = [
        { branchId: "br_main", pharmacyId: "pharm_qa", name: "Main Store", code: "MAIN", address: "MG Road, Mumbai", phone: "9820012345", isDefault: true, status: "active", createdAt: nowIso },
        { branchId: "br_east", pharmacyId: "pharm_qa", name: "Andheri East Branch", code: "ANDH", address: "Station Road, Mumbai", phone: "9820099999", isDefault: false, status: "active", createdAt: nowIso }
      ];
      const defaultPharmacy = {
        pharmacyId: "pharm_qa",
        name: "Shree Sai Medical & Wellness Pharmacy",
        addressLine: "14 MG Road, Andheri West",
        city: "Mumbai",
        state: "Maharashtra",
        pincode: "400053",
        phone: "9820012345",
        gstin: "27AABCU9603R1ZM",
        drugLicenceNo: "MH-MZ2-123456",
        invoicePrefix: "MZ",
        ownerUid: "qa_owner_1",
        ownerEmail: "qa.owner@medicalzen.in",
        planId: "professional",
        subscriptionStatus: "active",
        paymentStatus: "paid",
        requireScheduleHDetails: true,
        roundOffBill: true,
        createdAt: nowIso,
        updatedAt: nowIso
      };
      const defaultSettings = {
        pharmacyId: "pharm_qa",
        defaultBranchId: "br_main",
        lowStockDefaultThreshold: 15,
        expiryAlertDays: 90,
        udhaarEnabled: true,
        allowNewCreditSales: true,
        defaultCreditLimitPaise: 500000,
        defaultCreditPeriodDays: 30,
        defaultSupplyState: "Maharashtra",
        updatedAt: nowIso
      };
      const defaultProducts = [
        { productId: "prod_1", pharmacyId: "pharm_qa", productType: "medicine", name: "Dolo 650 Tablet", genericName: "Paracetamol", strength: "650 mg", dosageForm: "tablet", manufacturer: "Micro Labs", hsnCode: "30049099", gstPercent: 12, lowStockThreshold: 20, minStockUnits: 20, isScheduleH: false, packSize: "15 tablets per strip", unitsPerPack: 15, packConfigConfirmed: true, baseUnit: "tablet", status: "active", mrpPaise: 3400, createdAt: nowIso, updatedAt: nowIso },
        { productId: "prod_2", pharmacyId: "pharm_qa", productType: "medicine", name: "Augmentin 625 Duo", genericName: "Amoxicillin + Clavulanic Acid", strength: "625 mg", dosageForm: "tablet", manufacturer: "GSK", hsnCode: "30041020", gstPercent: 12, lowStockThreshold: 15, minStockUnits: 15, isScheduleH: true, packSize: "10 tablets per strip", unitsPerPack: 10, packConfigConfirmed: true, baseUnit: "tablet", status: "active", mrpPaise: 22000, createdAt: nowIso, updatedAt: nowIso }
      ];
      const defaultBatches = [
        { batchId: "bat_1", pharmacyId: "pharm_qa", branchId: "br_main", productId: "prod_1", batchNumber: "DL650A", expiryDate: futureIso, quantityOnHand: 120, purchasePricePaise: 180, sellingPricePaise: 225, mrpPaise: 227, status: "active", supplierName: "Apex Pharma", createdAt: nowIso, updatedAt: nowIso },
        { batchId: "bat_2", pharmacyId: "pharm_qa", branchId: "br_main", productId: "prod_2", batchNumber: "AUG99", expiryDate: soonIso, quantityOnHand: 8, purchasePricePaise: 1600, sellingPricePaise: 2100, mrpPaise: 2200, status: "active", supplierName: "Apex Pharma", createdAt: nowIso, updatedAt: nowIso },
        { batchId: "bat_3", pharmacyId: "pharm_qa", branchId: "br_main", productId: "prod_1", batchNumber: "OLD01", expiryDate: expiredIso, quantityOnHand: 10, purchasePricePaise: 150, sellingPricePaise: 220, mrpPaise: 227, status: "active", supplierName: "Apex Pharma", createdAt: nowIso, updatedAt: nowIso }
      ];
      const defaultGeneralCategories = [
        { categoryId: "otc_wellness", name: "OTC & Wellness", sortOrder: 1 },
        { categoryId: "baby_care", name: "Baby Care", sortOrder: 2 },
        { categoryId: "surgical", name: "Surgical & First Aid", sortOrder: 3 }
      ];
      const defaultGeneralItems = [
        { itemId: "gi_1", pharmacyId: "pharm_qa", branchId: "br_main", name: "Dettol Antiseptic Liquid 250ml", sku: "DET-250", barcode: "8901396112500", categoryId: "surgical", categoryName: "Surgical & First Aid", brand: "Dettol", unit: "bottle", currentStockQty: 18, reorderLevel: 10, purchaseCostPaise: 9800, purchasePricePaise: 9800, sellingPricePaise: 13500, mrpPaise: 14500, pricingStatus: "configured", taxCategory: "taxable", gstPercent: 12, status: "active", trackBatchExpiry: false, createdAt: nowIso, updatedAt: nowIso },
        { itemId: "gi_2", pharmacyId: "pharm_qa", branchId: "br_main", name: "Pampers Active Baby Pants L", sku: "PAMP-L", barcode: "4902430881234", categoryId: "baby_care", categoryName: "Baby Care", brand: "Pampers", unit: "pack", currentStockQty: 3, reorderLevel: 8, purchaseCostPaise: 52000, purchasePricePaise: 52000, sellingPricePaise: 64900, mrpPaise: 69900, pricingStatus: "configured", taxCategory: "taxable", gstPercent: 18, status: "active", trackBatchExpiry: false, createdAt: nowIso, updatedAt: nowIso }
      ];
      const defaultCustomers = [
        { customerId: "cust_1", pharmacyId: "pharm_qa", name: "Ramesh Kulkarni", phone: "9820111222", address: "Andheri West", gstin: null, notes: "Regular diabetes meds", creditLimitPaise: 500000, creditPeriodDays: 30, udhaarEnabled: true, creditBalancePaise: 45000, totalSpentPaise: 245000, status: "active", createdAt: nowIso, updatedAt: nowIso },
        { customerId: "cust_2", pharmacyId: "pharm_qa", name: "Priya Deshmukh", phone: "9819222333", address: "Lokhandwala", gstin: "27AABCU9603R1ZM", notes: "", creditLimitPaise: 200000, creditPeriodDays: 15, udhaarEnabled: false, creditBalancePaise: 0, totalSpentPaise: 82000, status: "active", createdAt: nowIso, updatedAt: nowIso }
      ];
      const defaultSuppliers = [
        { supplierId: "sup_1", pharmacyId: "pharm_qa", code: "APEX01", name: "Apex Pharma Distributors", phone: "9820555666", gstin: "27AABCA1234R1Z5", payableBalancePaise: 125000, status: "active", createdAt: nowIso, updatedAt: nowIso }
      ];
      const defaultSales = [
        {
          saleId: "sale_1", pharmacyId: "pharm_qa", branchId: "br_main", invoiceNumber: "MZ/26-27/0001", financialYear: "2026-27",
          customerId: "cust_1", customerName: "Ramesh Kulkarni", customerPhone: "9820111222",
          subtotalPaise: 45000, discountPaise: 0, gstPaise: 4821, roundOffPaise: 0, totalPaise: 45000,
          paymentMode: "credit", paymentStatus: "credit", collectedPaise: 0, creditDuePaise: 45000, creditRemainingPaise: 45000, creditPaidPaise: 0, amountPaidPaise: 0, changePaise: 0,
          status: "completed", shareToken: "tok_1", shareRevoked: false,
          scheduleH: { prescriberName: "Dr. Meera Joshi", prescriberRegNo: "MMC-45812", prescriptionDate: nowIso.slice(0,10) },
          lines: [
            { productId: "prod_2", productTypeSnapshot: "medicine", productNameSnapshot: "Augmentin 625 Duo", strengthSnapshot: "625 mg", batchId: "bat_2", batchNumberSnapshot: "AUG99", expiryDateSnapshot: soonIso, quantity: 15, unitPricePaise: 2100, lineTotalPaise: 31500, gstPercent: 12, gstPaise: 3375, costPricePaiseSnapshot: 1600 },
            { productId: "gi_1", productTypeSnapshot: "general", categoryNameSnapshot: "Surgical & First Aid", productNameSnapshot: "Dettol Antiseptic Liquid 250ml", strengthSnapshot: "", batchId: "GI_gi_1", batchNumberSnapshot: "GENERAL", expiryDateSnapshot: "", quantity: 1, unitPricePaise: 13500, lineTotalPaise: 13500, gstPercent: 12, gstPaise: 1446, costPricePaiseSnapshot: 9800 }
          ],
          createdAt: nowIso, updatedAt: nowIso, createdByUid: "qa_owner_1"
        }
      ];

      export const PharmacyProvider = ({ children }) => {
        const qs = new URLSearchParams(window.location.search);
        const isEmptyMode = qs.get("auditEmpty") === "1";
        const isOnboardingMode = qs.get("auditOnboarding") === "1";
        const isExpiredMode = qs.get("auditExpired") === "1";

        const [selectedBranchId, setSelectedBranchId] = useState("br_main");
        const [sales, setSales] = useState(isEmptyMode ? [] : defaultSales);
        const [customers, setCustomers] = useState(isEmptyMode ? [] : defaultCustomers);
        const [generalItems, setGeneralItems] = useState(isEmptyMode ? [] : defaultGeneralItems);
        const [products, setProducts] = useState(isEmptyMode ? [] : defaultProducts);
        const [batches, setBatches] = useState(isEmptyMode ? [] : defaultBatches);
        const [suppliers, setSuppliers] = useState(isEmptyMode ? [] : defaultSuppliers);
        const [purchases, setPurchases] = useState([]);
        const [returns, setReturns] = useState([]);
        const [heldBills, setHeldBills] = useState([]);
        const [operatingExpenses, setOperatingExpenses] = useState([]);

        const subscriptionAccess = isExpiredMode
          ? { isOperational: false, effectiveStatus: "expired", planId: "starter", blockReason: "expired", daysRemaining: 0, expiresAtIso: expiredIso, reasonForDenial: "Subscription expired — renew to resume writes." }
          : { isOperational: true, effectiveStatus: "active", planId: "professional", blockReason: null, daysRemaining: 28, expiresAtIso: futureIso, reasonForDenial: null };

        const value = {
          currentUser: { uid: "qa_owner_1", email: "qa.owner@medicalzen.in", emailVerified: true },
          currentPharmacy: isOnboardingMode ? null : defaultPharmacy,
          pharmacySettings: isOnboardingMode ? null : defaultSettings,
          pharmacies: isOnboardingMode ? [] : [defaultPharmacy],
          branches: isOnboardingMode ? [] : defaultBranches,
          selectedBranchId,
          setSelectedBranchId,
          memberships: [{ membershipId: "pharm_qa_qa_owner_1", pharmacyId: "pharm_qa", uid: "qa_owner_1", role: "owner", status: "active", allowedBranchIds: [] }],
          products,
          productBarcodes: [],
          batches,
          purchases,
          sales,
          stockMovements: [],
          auditLogs: [],
          inventoryAdjustments: [],
          stockAdjustmentRequests: [],
          stockTransfers: [],
          customers,
          suppliers,
          customerPayments: [],
          customerLedger: [],
          supplierPayments: [],
          supplierLedger: [],
          returns,
          heldBills,
          operatingExpenses,
          isOnline: true,
          authReady: true,
          pharmacyLoading: false,
          dataLoading: false,
          syncError: null,
          lastMutationError: null,
          clearMutationError: () => {},
          retrySync: () => {},
          isDemoMode: false,
          activateDemoMode: () => {},
          exitDemoMode: () => {},
          isPlatformAdmin: !isOnboardingMode,
          adminCheckLoading: false,
          subscriptionAccess,
          authorizeOperation: () => ({ allowed: subscriptionAccess.isOperational, reason: subscriptionAccess.reasonForDenial }),
          legacySessionSummary: { hasData: false, productsCount: 0, batchesCount: 0, salesCount: 0 },
          exportLegacySession: () => {},
          importLegacySession: async () => ({ imported: 0 }),
          clearLegacySession: () => {},
          currentRole: "owner",
          currentMembership: { role: "owner", status: "active" },
          revokedMembership: null,
          allowedBranches: defaultBranches,
          switchPharmacy: () => {},
          createPharmacy: async () => "pharm_qa",
          updatePharmacy: async () => {},
          updatePharmacySettings: async () => {},
          upsertBranch: async () => "br_new",
          adjustCustomerUdhaar: async () => ({ success: true, entryId: "e1", newCreditBalancePaise: 0 }),
          recordCustomerPayment: async () => ({ success: true, paymentId: "pay_1", receiptNumber: "RCPT-001", newCreditBalancePaise: 0 }),
          runBranchMigration: async () => ({ success: true, action: "plan", counts: {} }),
          upsertProduct: async (d) => ({ ...defaultProducts[0], ...d }),
          addCatalogueInventoryBatch: async () => ({ productId: "prod_1", batchId: "bat_1", movementId: "mov_1", reusedProduct: true }),
          updateProductPrices: async () => {},
          updateBatchPrices: async () => {},
          confirmProductPackaging: async () => {},
          archiveProduct: async () => {},
          generalCategories: defaultGeneralCategories,
          generalItems,
          generalItemMovements: [],
          generalItemReturns: [],
          legacyGeneralProducts: [],
          createGeneralItem: async () => ({ itemId: "gi_new", idempotentReplay: false }),
          updateGeneralItem: async () => {},
          setGeneralItemPricing: async () => {},
          setGeneralItemStatus: async () => {},
          updateGeneralItemStock: async () => ({ movementId: "gim_1", previousQty: 10, balanceAfter: 15, delta: 5 }),
          createGeneralItemReturn: async () => ({ returnId: "gir_1", totalPaise: 1000, idempotentReplay: false }),
          migrateLegacyGeneralItems: async () => ({ migrated: 0, skipped: 0 }),
          saveGeneralCategories: async () => {},
          linkBarcode: async () => {},
          lookupBarcode: async () => ({ found: false, notFound: true }),
          savePurchaseDraft: async () => "pur_1",
          postPurchase: async () => ({ purchaseId: "pur_1", grnNumber: "GRN-01" }),
          approveReorderDraftPos: async () => ({ createdPurchaseIds: ["pur_1"], poNumbers: ["PO-01"] }),
          postSale: async () => ({ saleId: "sale_new", invoiceNumber: "MZ/26-27/0002", totalPaise: 1000, shareToken: "tok_2" }),
          cancelSale: async (id, reason) => setSales((prev) => prev.map((s) => s.saleId === id ? { ...s, status: "cancelled", cancelReason: reason } : s)),
          changeBatchStatus: async () => {},
          adjustInventoryStock: async () => ({ adjustmentId: "adj_1", movementId: "mov_1", previousQuantity: 10, adjustedQuantity: 12, quantityDelta: 2 }),
          createStockAdjustmentRequest: async () => ({ requestId: "req_1", requestNumber: "ADJ-01", currentQuantitySnapshot: 10, requestedQuantity: 12, quantityDelta: 2, status: "pending" }),
          approveStockAdjustmentRequest: async () => ({ requestId: "req_1", requestNumber: "ADJ-01", adjustmentId: "adj_1", movementId: "mov_1", previousQuantity: 10, adjustedQuantity: 12, quantityDelta: 2 }),
          rejectStockAdjustmentRequest: async () => ({ requestId: "req_1", status: "rejected", rejectionReason: "Rejected" }),
          dispatchStockTransfer: async () => ({ transferId: "tr_1", transferNumber: "TR-01" }),
          receiveStockTransfer: async () => ({ transferId: "tr_1", status: "received" }),
          cancelStockTransfer: async () => ({ transferId: "tr_1", status: "cancelled" }),
          upsertCustomer: async (d) => ({ customerId: d.customerId || "cust_new" }),
          upsertSupplier: async () => "sup_new",
          recordSupplierPayment: async () => ({ paymentId: "sp_1", voucherNumber: "VCH-1", newPayableBalancePaise: 0 }),
          createReturn: async () => ({ returnId: "ret_1", creditNoteNumber: "CN-01", totalPaise: 1000 }),
          inspectSalesReturn: async () => ({ restockedCount: 1, quarantinedCount: 0, writtenOffCount: 0 }),
          parkHeldBill: async () => "hb_1",
          deleteHeldBill: async () => {},
          revokeShareLink: async () => {},
          rotateShareLink: async () => ({ shareToken: "tok_new", shareExpiresAt: futureIso }),
          getSharedInvoiceAsync: async () => ({ ...defaultSales[0], pharmacyName: defaultPharmacy.name, address: defaultPharmacy.addressLine, phone: defaultPharmacy.phone, items: defaultSales[0].lines.map((l) => ({ productName: l.productNameSnapshot, strength: l.strengthSnapshot, batchNumber: l.batchNumberSnapshot, expiryDate: l.expiryDateSnapshot, quantity: l.quantity, unitPricePaise: l.unitPricePaise, lineTotalPaise: l.lineTotalPaise })) }),
          getSharedInvoice: () => null,
          recordOperatingExpense: async () => "exp_1",
          voidOperatingExpense: async () => {},
          logScanAudit: async () => {}
        };
        return React.createElement(Ctx.Provider, { value }, children);
      };
      export const usePharmacy = () => useContext(Ctx);
    `;
    await route.fulfill({ status: 200, contentType: "application/javascript", body });
  });

  const routes = [
    "/",
    "/pos",
    "/inventory",
    "/catalogue",
    "/purchases",
    "/alerts",
    "/sales",
    "/sales/sale_1",
    "/reports",
    "/schedule-h-register",
    "/gmail",
    "/settings",
    "/billing",
    "/admin",
    "/i/tok_1",
    "/?auditOnboarding=1"
  ];
  const widths = [320, 390, 768, 1366];
  const report = [];

  for (const r of routes) {
    for (const w of widths) {
      await page.setViewportSize({ width: w, height: w <= 768 ? 844 : 900 });
      await page.goto("http://localhost:3000" + r, { waitUntil: "domcontentloaded" });
      try {
        await page.waitForFunction(() => (document.body.innerText || "").trim().length > 25 && !document.body.innerText.includes("Loading module") && !document.querySelector("main .animate-spin"), { timeout: 10000 });
      } catch {}
      await page.waitForTimeout(300);
      await page.evaluate(() => window.scrollTo(0, 0));
      const res = await page.evaluate(() => {
        const docEl = document.documentElement;
        const body = document.body;
        const overflowX = Math.max(docEl.scrollWidth, body.scrollWidth) - window.innerWidth;
        const h1 = document.querySelector("h1")?.textContent?.trim() || null;
        const h2 = document.querySelector("h2")?.textContent?.trim() || null;

        // Horizontal offenders
        const offenders = [];
        for (const el of Array.from(document.querySelectorAll("*"))) {
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) continue;
          const st = getComputedStyle(el);
          if (st.visibility === "hidden" || st.display === "none") continue;
          // Skip elements clipped inside an intentional horizontal scroller
          let insideHScroll = false;
          let p = el.parentElement;
          while (p) {
            const pst = getComputedStyle(p);
            if ((pst.overflowX === "auto" || pst.overflowX === "scroll") && p.getBoundingClientRect().right <= window.innerWidth + 2) {
              insideHScroll = true;
              break;
            }
            p = p.parentElement;
          }
          if (insideHScroll) continue;
          if (rect.right > window.innerWidth + 2 || rect.left < -2) {
            offenders.push({
              tag: el.tagName,
              cls: String(el.className || "").slice(0, 70),
              text: (el.textContent || "").trim().slice(0, 35),
              left: Math.round(rect.left),
              right: Math.round(rect.right)
            });
          }
        }

        // Clipped interactive text/buttons inside overflow-hidden containers (not intentional truncate labels)
        const clippedBtns = [];
        for (const btn of Array.from(document.querySelectorAll("button, a"))) {
          const rect = btn.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) continue;
          const st = getComputedStyle(btn);
          if (st.overflowX === "hidden" && btn.scrollWidth > btn.clientWidth + 4 && !st.textOverflow.includes("ellipsis")) {
            clippedBtns.push({ text: (btn.textContent || "").trim().slice(0, 40), sw: btn.scrollWidth, cw: btn.clientWidth });
          }
        }

        // Overlapping visible sibling controls
        const interactive = Array.from(document.querySelectorAll("button, a[href], input:not([type=hidden]), select")).filter((el) => {
          const rect = el.getBoundingClientRect();
          const st = getComputedStyle(el);
          return rect.width > 0 && rect.height > 0 && st.visibility !== "hidden" && st.display !== "none" && st.pointerEvents !== "none";
        });
        const bottomNavEl = document.querySelector("nav[aria-label=\"Mobile bottom navigation\"]");
        const overlaps = [];
        for (let i = 0; i < interactive.length; i++) {
          const a = interactive[i].getBoundingClientRect();
          for (let j = i + 1; j < interactive.length; j++) {
            if (interactive[i].contains(interactive[j]) || interactive[j].contains(interactive[i])) continue;
            // Fixed BottomNav overlays scrollable content during scroll; maxScrollCheck verifies full bottom clearance
            if (bottomNavEl && (bottomNavEl.contains(interactive[i]) !== bottomNavEl.contains(interactive[j]))) continue;
            const b = interactive[j].getBoundingClientRect();
            const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
            const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
            if (ix > 4 && iy > 4) {
              overlaps.push({
                a: (interactive[i].textContent || interactive[i].getAttribute("aria-label") || interactive[i].tagName).trim().slice(0, 30),
                b: (interactive[j].textContent || interactive[j].getAttribute("aria-label") || interactive[j].tagName).trim().slice(0, 30),
                ix: Math.round(ix), iy: Math.round(iy)
              });
            }
          }
        }

        // Small interactive targets on mobile widths (< 32px height for non-checkbox/radio controls)
        const tinyTargets = [];
        if (window.innerWidth <= 768) {
          for (const el of interactive) {
            if (el.tagName === "INPUT" && (el.type === "checkbox" || el.type === "radio")) continue;
            const rect = el.getBoundingClientRect();
            if (rect.height < 32 || rect.width < 32) {
              tinyTargets.push({
                tag: el.tagName,
                text: (el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 28),
                w: Math.round(rect.width),
                h: Math.round(rect.height)
              });
            }
          }
        }

        // DesktopSidebar footer clipping check at 768px
        let sidebarFooterCollision = false;
        if (window.innerWidth === 768) {
          const aside = document.querySelector("aside");
          if (aside) {
            const nav = aside.querySelector("nav");
            const footer = aside.lastElementChild;
            if (nav && footer && nav !== footer) {
              const lastNavLink = Array.from(nav.querySelectorAll("a")).pop();
              if (lastNavLink) {
                const lr = lastNavLink.getBoundingClientRect();
                const fr = footer.getBoundingClientRect();
                if (lr.bottom > fr.top + 1) {
                  sidebarFooterCollision = { lastLink: lastNavLink.textContent?.trim(), linkBottom: Math.round(lr.bottom), footerTop: Math.round(fr.top) };
                }
              }
            }
          }
        }

        // BottomNav fixed element collision with main content interactive controls at viewport bottom
        const bottomNav = document.querySelector("nav[aria-label=\"Mobile bottom navigation\"]");
        let bottomNavHits = [];
        if (bottomNav) {
          const navRect = bottomNav.getBoundingClientRect();
          for (const el of interactive) {
            if (bottomNav.contains(el)) continue;
            const r = el.getBoundingClientRect();
            const st = getComputedStyle(el);
            if (st.position === "fixed" || st.position === "sticky") {
              const iy = Math.min(r.bottom, navRect.bottom) - Math.max(r.top, navRect.top);
              if (iy > 4) {
                bottomNavHits.push({
                  text: (el.textContent || "").trim().slice(0, 35),
                  top: Math.round(r.top),
                  bottom: Math.round(r.bottom),
                  navTop: Math.round(navRect.top)
                });
              }
            }
          }
        }

        return {
          h1,
          h2,
          overflowX,
          offendersCount: offenders.length,
          offenders: offenders.slice(0, 5),
          clippedBtns: clippedBtns.slice(0, 5),
          overlaps: overlaps.slice(0, 5),
          tinyTargetsCount: tinyTargets.length,
          tinyTargets: tinyTargets.slice(0, 6),
          sidebarFooterCollision,
          bottomNavHits,
          bodyHead: (document.body.innerText || "").trim().slice(0, 80)
        };
      });
      report.push({ route: r, w, ...res });
    }
  }

  async function waitReady() {
    try {
      await page.waitForFunction(
        () => (document.body.innerText || "").trim().length > 25 &&
              !document.body.innerText.includes("Loading module") &&
              !document.querySelector("main .animate-spin"),
        { timeout: 10000 }
      );
    } catch {}
    await page.waitForTimeout(300);
  }

  // Round-3 checks
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("http://localhost:3000/", { waitUntil: "domcontentloaded" });
  await waitReady();

  // Interactive check 1: Empty Dashboard totals + "Add Customer" navigation -> activates Customers tab
  let addCustomerTabResult = null;
  let emptyDashText = "";
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("http://localhost:3000/?auditEmpty=1", { waitUntil: "domcontentloaded" });
    await waitReady();
    emptyDashText = await page.evaluate(() => document.body.innerText.slice(0, 350));
    const addCustLink = page.locator("button", { hasText: /^Add Customer$/i }).first();
    if (await addCustLink.count()) {
      await addCustLink.click();
      await waitReady();
      addCustomerTabResult = await page.evaluate(() => ({
        url: window.location.pathname + window.location.search,
        hasAddCustomerBtn: Boolean(Array.from(document.querySelectorAll("button")).find((b) => /Add Customer/i.test(b.textContent || ""))),
        customersTabActive: Boolean(Array.from(document.querySelectorAll("button")).find((b) => /^Customers/i.test(b.textContent || "") && (b.className.includes("teal") || b.className.includes("bg-white"))))
      }));
    }
  } catch (e) {
    addCustomerTabResult = { error: String(e) };
  }

  // Interactive check 1b: SalesPage Collect modal state reset & Add Customer validation at 390px
  let salesCollectCheck = null;
  let salesCustomerValidation = null;
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("http://localhost:3000/sales?tab=customers", { waitUntil: "domcontentloaded" });
    await waitReady();
    const collectBtn = page.locator("button", { hasText: /Collect/i }).first();
    if (await collectBtn.count()) {
      await collectBtn.click();
      await page.waitForTimeout(250);
      const selectBillsBtn = page.locator("button", { hasText: /Select Bills/i }).first();
      if (await selectBillsBtn.count()) {
        await selectBillsBtn.click();
        await page.waitForTimeout(200);
      }
      const closeBtn = page.locator("button[aria-label='Close'], button:has-text('Cancel')").first();
      if (await closeBtn.count()) await closeBtn.click();
      await page.waitForTimeout(200);
      await collectBtn.click();
      await page.waitForTimeout(200);
      salesCollectCheck = await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll("button"));
        const selBtn = btns.find((b) => /Select Bills/i.test(b.textContent || ""));
        return {
          modalOpen: Boolean(selBtn),
          selectBillsActiveAfterReopen: selBtn ? selBtn.className.includes("teal") || selBtn.className.includes("bg-slate-900") : null
        };
      });
      const closeBtn2 = page.locator("button[aria-label='Close'], button:has-text('Cancel')").first();
      if (await closeBtn2.count()) await closeBtn2.click();
      await page.waitForTimeout(200);
    }

    const addCustBtn = page.locator("button", { hasText: /Add Customer/i }).first();
    if (await addCustBtn.count()) {
      await addCustBtn.click();
      await page.waitForTimeout(250);
      const saveCustBtn = page.locator("button[type=submit]", { hasText: /Save Customer|Add Customer|Create/i }).first();
      if (await saveCustBtn.count()) {
        await saveCustBtn.scrollIntoViewIfNeeded();
        await saveCustBtn.click({ force: true });
        await page.waitForTimeout(250);
      }
      salesCustomerValidation = await page.evaluate(() => {
        const alertEl = document.querySelector("[role=alert]");
        const rect = alertEl ? alertEl.getBoundingClientRect() : null;
        return {
          hasAlert: Boolean(alertEl),
          text: alertEl ? alertEl.textContent?.trim() : null,
          visibleInViewport: rect ? rect.top >= 0 && rect.bottom <= window.innerHeight : false
        };
      });
    }
  } catch (e) {
    salesCollectCheck = { error: String(e) };
  }

  // Interactive check 2 & Screenshot 2: POS at 768px + Split mode overflow & Quick Add
  await page.setViewportSize({ width: 768, height: 844 });
  await page.goto("http://localhost:3000/pos", { waitUntil: "domcontentloaded" });
  await waitReady();
  let posDiagnostics = {};
  try {
    const splitBtn = page.locator("button", { hasText: /^Split$/i }).first();
    if (await splitBtn.count()) await splitBtn.click();
    await page.waitForTimeout(250);
    posDiagnostics.w768SplitOverflowX = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth);
    await page.screenshot({ path: ".playwright-cli/r4-pos-768.png" });

    await page.setViewportSize({ width: 320, height: 844 });
    await page.waitForTimeout(250);
    const dettolBtn = page.locator("button", { hasText: /Dettol/i }).first();
    if (await dettolBtn.count()) await dettolBtn.click();
    await page.waitForTimeout(200);
    const billTabBtn = page.locator("button", { hasText: /Current Bill|Bill/i }).first();
    if (await billTabBtn.count()) await billTabBtn.click();
    await page.waitForTimeout(250);
    posDiagnostics.w320BillOverflowX = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth);
  } catch (e) {
    posDiagnostics.error = String(e);
  }

  // Interactive check 2b: GeneralItemModal validation at 390px
  let generalItemValidation = null;
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("http://localhost:3000/inventory", { waitUntil: "domcontentloaded" });
    await waitReady();
    const giTab = page.locator("button", { hasText: /General Items/i }).first();
    if (await giTab.count()) {
      await giTab.click();
      await page.waitForTimeout(250);
      const newGiBtn = page.locator("button", { hasText: /New General Item|Add General Item/i }).first();
      if (await newGiBtn.count()) {
        await newGiBtn.click();
        await page.waitForTimeout(250);
        const submitGi = page.locator("button[type=submit]", { hasText: /Create General Item/i }).first();
        if (await submitGi.count()) {
          await submitGi.click({ force: true });
          await page.waitForTimeout(250);
        }
        generalItemValidation = await page.evaluate(() => {
          const alertEl = document.querySelector("[role=alert]");
          const rect = alertEl ? alertEl.getBoundingClientRect() : null;
          return {
            hasAlert: Boolean(alertEl),
            text: alertEl ? alertEl.textContent?.trim() : null,
            visibleInViewport: rect ? rect.top >= 0 && rect.bottom <= window.innerHeight : false
          };
        });
      }
    }
  } catch (e) {
    generalItemValidation = { error: String(e) };
  }

  // Round-3 Screenshot 2: 320px Admin Dashboard
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("http://localhost:3000/admin", { waitUntil: "domcontentloaded" });
  await waitReady();
  await page.screenshot({ path: ".playwright-cli/r3-admin-320.png" });

  // Interactive check 3: Onboarding validation at 320px
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("http://localhost:3000/?auditOnboarding=1", { waitUntil: "domcontentloaded" });
  await waitReady();
  let onboardingDiag = {};
  try {
    const submitBtn = page.locator("button[type=submit]").first();
    if (await submitBtn.count()) {
      await submitBtn.scrollIntoViewIfNeeded();
      await submitBtn.click({ force: true });
      await page.waitForTimeout(300);
    }
    onboardingDiag = await page.evaluate(() => {
      const alertEl = document.querySelector("[role=alert]");
      const rect = alertEl ? alertEl.getBoundingClientRect() : null;
      return {
        scrollY: Math.round(window.scrollY),
        hasAlert: Boolean(alertEl),
        text: alertEl ? alertEl.textContent?.trim() : null,
        visibleInViewport: rect ? rect.top >= 0 && rect.bottom <= window.innerHeight : false
      };
    });
  } catch (e) {
    onboardingDiag.error = String(e);
  }

  // Interactive check 4: Expired state
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://localhost:3000/?auditExpired=1", { waitUntil: "domcontentloaded" });
  await waitReady();
  const expiredBanner = await page.evaluate(() => ({
    hasReadOnly: document.body.innerText.includes("Read-Only Mode"),
    overflowX: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth
  }));

  // Interactive check 5: Max-scroll BottomNav clearance at 320px
  const maxScrollCheck = [];
  for (const sr of ["/pos", "/inventory", "/sales", "/settings"]) {
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto("http://localhost:3000" + sr, { waitUntil: "domcontentloaded" });
    await waitReady();
    const res = await page.evaluate(() => {
      window.scrollTo(0, document.body.scrollHeight);
      const nav = document.querySelector('nav[aria-label="Mobile bottom navigation"]');
      const main = document.querySelector("main");
      if (!nav || !main) return { route: location.pathname, ok: true };
      const navTop = nav.getBoundingClientRect().top;
      const lastBtn = Array.from(main.querySelectorAll("button, a[href]"))
        .map((el) => ({ text: (el.textContent || "").trim().slice(0, 30), r: el.getBoundingClientRect() }))
        .filter((x) => x.r.width > 0 && x.r.height > 0)
        .sort((a, b) => b.r.bottom - a.r.bottom)[0];
      return {
        route: location.pathname,
        navTop: Math.round(navTop),
        lastInteractiveBottom: lastBtn ? Math.round(lastBtn.r.bottom) : null,
        lastInteractiveText: lastBtn ? lastBtn.text : null,
        cleared: lastBtn ? lastBtn.r.bottom <= navTop + 2 : true
      };
    });
    maxScrollCheck.push(res);
  }

  return JSON.stringify({
    pageErrors,
    issues: report.filter((x) => x.overflowX > 0 || x.offendersCount > 0 || x.clippedBtns.length > 0 || x.overlaps.length > 0 || x.sidebarFooterCollision || x.bottomNavHits.length > 0 || !x.h1),
    tinySummary: report.filter((x) => x.tinyTargetsCount > 0).map((x) => ({ route: x.route, w: x.w, count: x.tinyTargetsCount, sample: x.tinyTargets })),
    totalChecked: report.length,
    addCustomerTabResult,
    salesCollectCheck,
    salesCustomerValidation,
    generalItemValidation,
    posDiagnostics,
    onboardingDiag,
    emptyDashText,
    expiredBanner,
    maxScrollCheck
  }, null, 2);
}