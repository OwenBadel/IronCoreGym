import { Router } from 'express';
import { getDb, runInTransaction } from '../db/connection.js';
import {
  addDurationISO,
  nowLocalSQLite,
  safeJsonParse,
  todayISO,
} from '../lib/helpers.js';
import {
  requireAuth,
  requireGymContext,
  requirePermission,
  logAudit,
} from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireGymContext);

/* ==================== PRODUCTS & INVENTORY ==================== */
router.get('/products', (req, res) => {
  const db = getDb();
  const q = String(req.query.q || '').trim().toLowerCase();
  const rows = db
    .prepare('SELECT * FROM products WHERE gym_id = ? ORDER BY is_active DESC, name ASC')
    .all(req.gymId!) as Record<string, unknown>[];

  const filtered = q
    ? rows.filter((p) =>
        `${p.name} ${p.barcode} ${p.sku} ${p.category}`.toLowerCase().includes(q)
      )
    : rows;

  res.json({
    products: filtered.map((p) => ({
      id: p.id,
      barcode: p.barcode,
      sku: p.sku,
      name: p.name,
      category: p.category,
      costPrice: Number(p.cost_price),
      salePrice: Number(p.sale_price),
      margin: Number(p.sale_price) - Number(p.cost_price),
      stock: Number(p.stock),
      minStock: Number(p.min_stock),
      lowStock: Number(p.stock) <= Number(p.min_stock),
      imageUrl: p.image_url,
      isActive: Boolean(p.is_active),
    })),
  });
});

router.post('/products', requirePermission({ module: 'inventory' }), (req, res) => {
  const b = req.body as Record<string, unknown>;
  const name = String(b.name || '').trim();
  if (!name) {
    res.status(400).json({ error: 'El nombre del producto es obligatorio.' });
    return;
  }
  const db = getDb();
  const ins = db
    .prepare(
      `INSERT INTO products (gym_id, barcode, sku, name, category, cost_price, sale_price, stock, min_stock)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.gymId!,
      String(b.barcode || ''),
      String(b.sku || ''),
      name,
      String(b.category || 'Suplementos'),
      Number(b.costPrice || 0),
      Number(b.salePrice || 0),
      Number(b.stock || 0),
      Number(b.minStock || 5)
    );
  const created = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(ins.lastInsertRowid));
  logAudit(req.gymId!, req.user, 'CREATE_PRODUCT', 'product', String(ins.lastInsertRowid), { name });
  res.status(201).json({ product: created });
});

router.put('/products/:id', requirePermission({ module: 'inventory' }), (req, res) => {
  const id = Number(req.params.id);
  const b = req.body as Record<string, unknown>;
  const db = getDb();
  db.prepare(
    `UPDATE products SET
       barcode = COALESCE(?, barcode),
       sku = COALESCE(?, sku),
       name = COALESCE(?, name),
       category = COALESCE(?, category),
       cost_price = COALESCE(?, cost_price),
       sale_price = COALESCE(?, sale_price),
       stock = COALESCE(?, stock),
       min_stock = COALESCE(?, min_stock),
       is_active = COALESCE(?, is_active)
     WHERE id = ? AND gym_id = ?`
  ).run(
    b.barcode !== undefined ? String(b.barcode) : null,
    b.sku !== undefined ? String(b.sku) : null,
    b.name ? String(b.name) : null,
    b.category ? String(b.category) : null,
    b.costPrice !== undefined ? Number(b.costPrice) : null,
    b.salePrice !== undefined ? Number(b.salePrice) : null,
    b.stock !== undefined ? Number(b.stock) : null,
    b.minStock !== undefined ? Number(b.minStock) : null,
    b.isActive !== undefined ? (b.isActive ? 1 : 0) : null,
    id,
    req.gymId!
  );
  res.json({ ok: true });
});

router.delete('/products/:id', requirePermission('can_delete'), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  db.prepare('DELETE FROM products WHERE id = ? AND gym_id = ?').run(id, req.gymId!);
  logAudit(req.gymId!, req.user, 'DELETE_PRODUCT', 'product', id);
  res.json({ ok: true });
});

/* ==================== SUPPLIER PURCHASES (STOCK IN + EXPENSE) ==================== */
router.get('/purchases', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM product_purchases WHERE gym_id = ? ORDER BY created_at DESC LIMIT 40')
    .all(req.gymId!) as Record<string, unknown>[];
  res.json({
    purchases: rows.map((r) => ({
      ...r,
      items: safeJsonParse(r.items_json as string, []),
    })),
  });
});

router.post('/purchases', requirePermission({ module: 'inventory' }), (req, res) => {
  const { supplierName, paymentMethod, notes, items } = req.body as {
    supplierName?: string;
    paymentMethod?: string;
    notes?: string;
    items?: Array<{ productId: number; quantity: number; unitCost: number }>;
  };
  if (!Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: 'Agrega al menos un producto a la compra.' });
    return;
  }

  const db = getDb();
  const gymId = req.gymId!;
  const openShift = db
    .prepare(`SELECT id FROM cash_shifts WHERE gym_id = ? AND status = 'OPEN' ORDER BY id DESC LIMIT 1`)
    .get(gymId) as { id: number } | undefined;
  const now = nowLocalSQLite();

  const purchaseId = runInTransaction(db, () => {
    let totalCost = 0;
    const enrichedItems: Array<Record<string, unknown>> = [];

    for (const item of items) {
      const prod = db
        .prepare('SELECT id, name, cost_price FROM products WHERE id = ? AND gym_id = ?')
        .get(item.productId, gymId) as { id: number; name: string; cost_price: number } | undefined;
      if (!prod) continue;
      const qty = Math.max(1, Number(item.quantity || 1));
      const unitCost = Number(item.unitCost ?? prod.cost_price);
      const lineTotal = qty * unitCost;
      totalCost += lineTotal;
      db.prepare('UPDATE products SET stock = stock + ?, cost_price = ? WHERE id = ?').run(
        qty,
        unitCost,
        prod.id
      );
      enrichedItems.push({ productId: prod.id, name: prod.name, quantity: qty, unitCost, lineTotal });
    }

    const pRes = db
      .prepare(
        `INSERT INTO product_purchases (gym_id, supplier_name, payment_method, total_cost, notes, items_json, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        gymId,
        String(supplierName || 'Proveedor General'),
        String(paymentMethod || 'Efectivo'),
        totalCost,
        String(notes || ''),
        JSON.stringify(enrichedItems),
        req.user!.id,
        now
      );
    const pid = Number(pRes.lastInsertRowid);

    db.prepare(
      `INSERT INTO cash_movements (gym_id, cash_shift_id, concept_name, type, payment_method, amount, reference_type, reference_id, notes, created_by, created_at)
       VALUES (?, ?, 'Compra a Proveedores', 'EXPENSE', ?, ?, 'PURCHASE', ?, ?, ?, ?)`
    ).run(
      gymId,
      openShift?.id ?? null,
      String(paymentMethod || 'Efectivo'),
      totalCost,
      pid,
      `Compra a ${supplierName || 'Proveedor'} (${enrichedItems.length} ítems)`,
      req.user!.id,
      now
    );

    return pid;
  });

  logAudit(gymId, req.user, 'CREATE_PURCHASE', 'product_purchase', purchaseId);
  res.status(201).json({ ok: true, id: purchaseId });
});

/* ==================== POS SALES (PRODUCTS + CROSS-SELL PLAN + SPLIT PAYMENTS + CREDIT) ==================== */
router.get('/sales', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT s.*, u.full_name as seller_name
       FROM sales s LEFT JOIN users u ON u.id = s.created_by
       WHERE s.gym_id = ?
       ORDER BY s.created_at DESC
       LIMIT 60`
    )
    .all(req.gymId!) as Record<string, unknown>[];

  const getItems = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?');
  res.json({
    sales: rows.map((s) => ({
      ...s,
      paymentMethods: safeJsonParse(s.payment_methods_json as string, []),
      items: getItems.all(s.id as number),
    })),
  });
});

router.post('/sales', requirePermission({ module: 'pos' }), (req, res) => {
  const b = req.body as {
    memberId?: number | null;
    customerName?: string;
    items?: Array<{
      itemType: 'PRODUCT' | 'PLAN' | 'DAY_PASS';
      refId?: number;
      description?: string;
      quantity?: number;
      unitPrice?: number;
    }>;
    discountType?: 'AMOUNT' | 'PERCENT';
    discountValue?: number;
    paymentMethods?: Array<{ method: string; amount: number }>;
    notes?: string;
  };

  if (!Array.isArray(b.items) || b.items.length === 0) {
    res.status(400).json({ error: 'El carrito está vacío. Agrega al menos un producto o plan.' });
    return;
  }

  const discountValue = Math.max(0, Number(b.discountValue || 0));
  if (discountValue > 0 && !req.user!.permissions.can_apply_discounts && !req.user!.isSuperadmin) {
    res.status(403).json({ error: 'Tu rol no tiene permiso para aplicar descuentos.' });
    return;
  }

  const db = getDb();
  const gymId = req.gymId!;
  const hasPlan = b.items.some((i) => i.itemType === 'PLAN');
  if (hasPlan && !b.memberId) {
    res.status(400).json({ error: 'Para vender una membresía en el POS debes seleccionar un socio registrado.' });
    return;
  }

  const gym = db.prepare('SELECT tax_rate, day_pass_price FROM gyms WHERE id = ?').get(gymId) as {
    tax_rate: number;
    day_pass_price: number;
  };
  let customerName = String(b.customerName || 'Cliente Ocasional').trim();
  if (b.memberId) {
    const mem = db
      .prepare('SELECT first_name, last_name FROM members WHERE id = ? AND gym_id = ?')
      .get(b.memberId, gymId) as { first_name: string; last_name: string } | undefined;
    if (mem) customerName = `${mem.first_name} ${mem.last_name}`.trim();
  }

  const openShift = db
    .prepare(`SELECT id FROM cash_shifts WHERE gym_id = ? AND status = 'OPEN' ORDER BY id DESC LIMIT 1`)
    .get(gymId) as { id: number } | undefined;
  const now = nowLocalSQLite();
  const today = todayISO();

  try {
    const saleId = runInTransaction(db, () => {
      const resolvedItems: Array<{
        itemType: string;
        refId: number | null;
        description: string;
        quantity: number;
        unitPrice: number;
        totalPrice: number;
      }> = [];

      let subtotal = 0;

      for (const raw of b.items!) {
        const qty = Math.max(1, Number(raw.quantity || 1));
        if (raw.itemType === 'PRODUCT' && raw.refId) {
          const prod = db
            .prepare('SELECT * FROM products WHERE id = ? AND gym_id = ?')
            .get(raw.refId, gymId) as Record<string, unknown> | undefined;
          if (!prod) throw new Error('Producto no encontrado en inventario.');
          if (Number(prod.stock) < qty) {
            throw new Error(`Stock insuficiente de "${prod.name}" (disponible: ${prod.stock}).`);
          }
          const unitPrice = Number(raw.unitPrice ?? prod.sale_price);
          const totalPrice = unitPrice * qty;
          subtotal += totalPrice;
          db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?').run(qty, Number(prod.id));
          resolvedItems.push({
            itemType: 'PRODUCT',
            refId: Number(prod.id),
            description: String(prod.name),
            quantity: qty,
            unitPrice,
            totalPrice,
          });
        } else if (raw.itemType === 'PLAN' && raw.refId) {
          const plan = db
            .prepare('SELECT * FROM membership_plans WHERE id = ? AND gym_id = ?')
            .get(raw.refId, gymId) as Record<string, unknown> | undefined;
          if (!plan) throw new Error('Plan no encontrado.');
          const unitPrice = Number(raw.unitPrice ?? plan.price);
          const totalPrice = unitPrice;
          subtotal += totalPrice;

          // Chain subscription date automatically
          const lastSub = db
            .prepare(`SELECT end_date FROM member_subscriptions WHERE member_id = ? AND status = 'ACTIVE' ORDER BY end_date DESC LIMIT 1`)
            .get(b.memberId!) as { end_date: string } | undefined;
          const startDate = lastSub && lastSub.end_date >= today ? lastSub.end_date : today;
          const endDate = addDurationISO(startDate, String(plan.duration_type), Number(plan.duration_value));

          resolvedItems.push({
            itemType: 'PLAN',
            refId: Number(plan.id),
            description: `${plan.name} (${startDate} → ${endDate})`,
            quantity: 1,
            unitPrice,
            totalPrice,
          });

          db.prepare(
            `INSERT INTO member_subscriptions (gym_id, member_id, plan_id, plan_name_snapshot, start_date, end_date, sessions_total, total_price, amount_paid, balance_due, status, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'ACTIVE', ?)`
          ).run(
            gymId,
            b.memberId!,
            Number(plan.id),
            String(plan.name),
            startDate,
            endDate,
            plan.sessions_limit ? Number(plan.sessions_limit) : null,
            totalPrice,
            totalPrice,
            req.user!.id
          );
        } else {
          const unitPrice = Number(raw.unitPrice ?? gym.day_pass_price);
          const totalPrice = unitPrice * qty;
          subtotal += totalPrice;
          resolvedItems.push({
            itemType: 'DAY_PASS',
            refId: null,
            description: raw.description || 'Pase Diario / Servicio',
            quantity: qty,
            unitPrice,
            totalPrice,
          });
        }
      }

      const discountType = b.discountType === 'PERCENT' ? 'PERCENT' : 'AMOUNT';
      const discountAmount =
        discountType === 'PERCENT'
          ? Math.round((subtotal * Math.min(100, discountValue)) / 100)
          : Math.min(subtotal, discountValue);
      const taxable = Math.max(0, subtotal - discountAmount);
      const taxAmount = Math.round((taxable * Number(gym.tax_rate || 0)) / 100);
      const total = taxable + taxAmount;

      const payments =
        Array.isArray(b.paymentMethods) && b.paymentMethods.length > 0
          ? b.paymentMethods.filter((p) => Number(p.amount) > 0)
          : [{ method: 'Efectivo', amount: total }];

      const amountPaid = payments.reduce((acc, p) => acc + Number(p.amount), 0);
      const balanceDue = Math.max(0, total - amountPaid);

      // If a plan was sold with partial payment/credit, assign balanceDue to the newest subscription
      if (hasPlan && balanceDue > 0 && b.memberId) {
        const newestSub = db
          .prepare('SELECT id, total_price FROM member_subscriptions WHERE member_id = ? ORDER BY id DESC LIMIT 1')
          .get(b.memberId) as { id: number; total_price: number } | undefined;
        if (newestSub) {
          db.prepare('UPDATE member_subscriptions SET amount_paid = ?, balance_due = ? WHERE id = ?').run(
            Math.max(0, newestSub.total_price - balanceDue),
            balanceDue,
            newestSub.id
          );
        }
      }

      const saleType =
        hasPlan && resolvedItems.some((i) => i.itemType === 'PRODUCT')
          ? 'MIXED'
          : hasPlan
            ? 'MEMBERSHIP'
            : 'POS';
      const count = (db.prepare('SELECT COUNT(*) as c FROM sales WHERE gym_id = ?').get(gymId) as { c: number }).c;
      const receiptNumber = `POS-${gymId}-${String(count + 1001)}`;

      const sRes = db
        .prepare(
          `INSERT INTO sales (
            gym_id, receipt_number, member_id, customer_name, sale_type, subtotal, discount_type, discount_value,
            discount_amount, tax_amount, total, amount_paid, balance_due, payment_methods_json, status, notes, cash_shift_id, created_by, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          gymId,
          receiptNumber,
          b.memberId ?? null,
          customerName,
          saleType,
          subtotal,
          discountType,
          discountValue,
          discountAmount,
          taxAmount,
          total,
          amountPaid,
          balanceDue,
          JSON.stringify(payments),
          balanceDue > 0 ? 'PARTIAL' : 'PAID',
          String(b.notes || ''),
          openShift?.id ?? null,
          req.user!.id,
          now
        );
      const sid = Number(sRes.lastInsertRowid);

      const insItem = db.prepare(
        `INSERT INTO sale_items (sale_id, item_type, item_ref_id, description, quantity, unit_price, total_price)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );
      for (const it of resolvedItems) {
        insItem.run(sid, it.itemType, it.refId, it.description, it.quantity, it.unitPrice, it.totalPrice);
      }

      const conceptName = saleType === 'MEMBERSHIP' ? 'Pago de Membresía' : 'Venta de Productos (POS)';
      for (const p of payments) {
        db.prepare(
          `INSERT INTO cash_movements (gym_id, cash_shift_id, concept_name, type, payment_method, amount, reference_type, reference_id, notes, created_by, created_at)
           VALUES (?, ?, ?, 'INCOME', ?, ?, 'SALE', ?, ?, ?, ?)`
        ).run(gymId, openShift?.id ?? null, conceptName, p.method, Number(p.amount), sid, `${receiptNumber} — ${customerName}`, req.user!.id, now);
      }

      return sid;
    });

    const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(saleId) as Record<string, unknown>;
    const items = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(saleId);
    logAudit(gymId, req.user, 'POS_SALE', 'sale', saleId, { total: sale.total });
    res.status(201).json({
      receipt: {
        ...sale,
        paymentMethods: safeJsonParse(sale.payment_methods_json as string, []),
        items,
      },
    });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

/** Void / cancel a sale (guarded by anti-theft permission `can_void_payments`!) */
router.post('/sales/:id/void', requirePermission('can_void_payments'), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const gymId = req.gymId!;
  const sale = db.prepare('SELECT * FROM sales WHERE id = ? AND gym_id = ?').get(id, gymId) as Record<string, unknown> | undefined;
  if (!sale) {
    res.status(404).json({ error: 'Venta no encontrada.' });
    return;
  }
  if (sale.status === 'VOIDED') {
    res.status(400).json({ error: 'Esta venta ya fue anulada.' });
    return;
  }

  const items = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(id) as Record<string, unknown>[];
  const payments = safeJsonParse<Array<{ method: string; amount: number }>>(sale.payment_methods_json as string, []);
  const openShift = db
    .prepare(`SELECT id FROM cash_shifts WHERE gym_id = ? AND status = 'OPEN' ORDER BY id DESC LIMIT 1`)
    .get(gymId) as { id: number } | undefined;

  runInTransaction(db, () => {
    db.prepare(`UPDATE sales SET status = 'VOIDED' WHERE id = ?`).run(id);
    // Restore product stock
    for (const it of items) {
      if (it.item_type === 'PRODUCT' && it.item_ref_id) {
        db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?').run(Number(it.quantity), Number(it.item_ref_id));
      }
    }
    // Reversal movement in cash ledger (auditable, like Gym Hdeleon!)
    for (const pm of payments) {
      if (Number(pm.amount) > 0) {
        db.prepare(
          `INSERT INTO cash_movements (gym_id, cash_shift_id, concept_name, type, payment_method, amount, reference_type, reference_id, notes, created_by, created_at)
           VALUES (?, ?, 'Anulación / Reembolso', 'EXPENSE', ?, ?, 'SALE_VOID', ?, ?, ?, ?)`
        ).run(gymId, openShift?.id ?? null, pm.method, Number(pm.amount), id, `Anulación ${sale.receipt_number}`, req.user!.id, nowLocalSQLite());
      }
    }
  });

  logAudit(gymId, req.user, 'VOID_SALE', 'sale', id, { receipt: sale.receipt_number });
  res.json({ ok: true });
});

export default router;
