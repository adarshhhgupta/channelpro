-- Seed Data for ChannelPro Platform

-- 1. Manufacturers
INSERT INTO manufacturers (id, name, contact_email, contact_phone, lead_time_days) VALUES
('mfg_01', 'Godrej Consumer Products Ltd', 'supplychain@godrejcp.com', '+91 22 2518 8010', 5),
('mfg_02', 'Cipla Health Ltd', 'distribution@ciplahealth.in', '+91 22 2482 6000', 4),
('mfg_03', 'Dabur India Ltd', 'orders@dabur.com', '+91 120 3982000', 6)
ON CONFLICT (id) DO NOTHING;

-- 2. Retailers (credit limits aligned across seed.sql, backend db.ts, and frontend DistributorContext)
INSERT INTO retailers (id, name, contact_name, phone, city, payment_mode, credit_limit, outstanding_balance, tier) VALUES
('ret_01', 'Sri Krishna Stores', 'Krishna Kumar', '+91 98450 12345', 'Bengaluru', 'credit-limit', 80000.00, 12400.00, 'gold'),
('ret_02', 'New Milan Traders', 'Sunil Milan', '+91 98450 23456', 'Mysuru', 'prepaid-only', 0.00, 0.00, 'silver'),
('ret_03', 'Raghav Agencies', 'Raghavendra Rao', '+91 98450 34567', 'Bengaluru', 'credit-limit', 50000.00, 38600.00, 'bronze'),
('ret_04', 'Venkatesh Enterprises', 'Venkatesh Babu', '+91 98450 45678', 'Hubballi', 'credit-limit', 120000.00, 34600.00, 'platinum'),
('ret_05', 'Annapurna Bazaar', 'Annapurna Devi', '+91 98450 56789', 'Belagavi', 'cash-on-delivery', 0.00, 0.00, 'silver')
ON CONFLICT (id) DO NOTHING;

INSERT INTO credit_ledger (retailer_id, credit_limit, outstanding_balance) VALUES
('ret_01', 80000.00, 12400.00),
('ret_02', 0.00, 0.00),
('ret_03', 50000.00, 38600.00),
('ret_04', 120000.00, 34600.00),
('ret_05', 0.00, 0.00)
ON CONFLICT (retailer_id) DO NOTHING;

-- 3. Products
INSERT INTO products (sku, name, category, manufacturer_id, unit_price, cost_price, reorder_point, safety_stock, unit_of_measure) VALUES
('GC-SOAP-75G', 'Cinthol Original Soap 75g (Pack of 4)', 'Personal Care', 'mfg_01', 140.00, 112.00, 120, 30, 'Packs'),
('GC-HIT-400ML', 'Godrej Kala HIT Mosquito Spray 400ml', 'Household', 'mfg_01', 230.00, 184.00, 80, 20, 'Cans'),
('CH-ORSL-200ML', 'Cipla ORS Apple Flavor 200ml Liquid', 'Pharma Wellness', 'mfg_02', 35.00, 26.50, 250, 50, 'Tetrapacks'),
('CH-NICO-4MG', 'Nicotex Mint Chewing Gum 4mg (9s)', 'Pharma Wellness', 'mfg_02', 110.00, 85.00, 40, 10, 'Strips'),
('DB-HONEY-500G', 'Dabur 100% Pure Honey 500g Squeeze Bottle', 'FMCG Foods', 'mfg_03', 245.00, 196.00, 60, 15, 'Jars')
ON CONFLICT (sku) DO NOTHING;

-- 4. Initial Stock Batches & Ledger Movement
INSERT INTO stock_batches (id, sku, quantity, received_date, expiry_date, source_goods_receipt_id) VALUES
('batch_101', 'GC-SOAP-75G', 180, CURRENT_DATE - INTERVAL '15 days', CURRENT_DATE + INTERVAL '365 days', 'gr_1001'),
('batch_102', 'GC-HIT-400ML', 45, CURRENT_DATE - INTERVAL '65 days', CURRENT_DATE + INTERVAL '500 days', 'gr_1002'),
('batch_103', 'CH-ORSL-200ML', 320, CURRENT_DATE - INTERVAL '10 days', CURRENT_DATE + INTERVAL '240 days', 'gr_1003'),
('batch_104', 'CH-NICO-4MG', 25, CURRENT_DATE - INTERVAL '20 days', CURRENT_DATE + INTERVAL '180 days', 'gr_1004'),
('batch_105', 'DB-HONEY-500G', 95, CURRENT_DATE - INTERVAL '5 days', CURRENT_DATE + INTERVAL '400 days', 'gr_1005')
ON CONFLICT (id) DO NOTHING;

-- Stock Movements
INSERT INTO stock_movements (id, sku, type, delta, balance_after, reference_type, reference_id, reference_label, created_at) VALUES
('sm_01', 'GC-SOAP-75G', 'IN', 300, 300, 'goods_receipt', 'gr_1001', 'Initial Inbound PO-901', CURRENT_TIMESTAMP - INTERVAL '15 days'),
('sm_02', 'GC-SOAP-75G', 'OUT', -120, 180, 'order', 'PO-2214', 'Order Sri Krishna Stores', CURRENT_TIMESTAMP - INTERVAL '2 days'),
('sm_03', 'GC-HIT-400ML', 'IN', 100, 100, 'goods_receipt', 'gr_1002', 'Initial Inbound PO-902', CURRENT_TIMESTAMP - INTERVAL '65 days'),
('sm_04', 'GC-HIT-400ML', 'OUT', -55, 45, 'order', 'PO-2210', 'Order Venkatesh Enterprises', CURRENT_TIMESTAMP - INTERVAL '40 days'),
('sm_05', 'CH-NICO-4MG', 'IN', 50, 50, 'goods_receipt', 'gr_1004', 'Initial Inbound PO-904', CURRENT_TIMESTAMP - INTERVAL '20 days'),
('sm_06', 'CH-NICO-4MG', 'OUT', -25, 25, 'order', 'PO-2212', 'Order Raghav Agencies', CURRENT_TIMESTAMP - INTERVAL '5 days')
ON CONFLICT (id) DO NOTHING;

-- 5. Orders (with Payment-Gate status)
INSERT INTO orders (id, retailer_id, status, payment_mode, total_amount, hold_reason, created_at) VALUES
('PO-2214', 'ret_01', 'approved', 'credit-limit', 12400.00, NULL, CURRENT_TIMESTAMP - INTERVAL '2 days'),
('PO-2215', 'ret_02', 'held', 'prepaid-only', 8150.00, 'Prepaid terms: Awaiting payment confirmation', CURRENT_TIMESTAMP - INTERVAL '1 day'),
('PO-2216', 'ret_03', 'held', 'credit-limit', 21000.00, 'Credit Limit Exceeded (Limit: ₹50,000, Current Balance: ₹38,600)', CURRENT_TIMESTAMP - INTERVAL '4 hours'),
('PO-2217', 'ret_04', 'approved', 'credit-limit', 34600.00, NULL, CURRENT_TIMESTAMP - INTERVAL '1 day'),
('PO-2218', 'ret_05', 'placed', 'cash-on-delivery', 6300.00, NULL, CURRENT_TIMESTAMP - INTERVAL '30 minutes'),
('PO-2200', 'ret_03', 'delivered', 'credit-limit', 21500.00, NULL, CURRENT_TIMESTAMP - INTERVAL '65 days'),
('PO-2150', 'ret_03', 'delivered', 'credit-limit', 21000.00, NULL, CURRENT_TIMESTAMP - INTERVAL '100 days')
ON CONFLICT (id) DO NOTHING;

-- Order Items
INSERT INTO order_items (id, order_id, sku, requested_qty, allocated_qty, unit_price, subtotal) VALUES
('oi_01', 'PO-2214', 'GC-SOAP-75G', 80, 80, 140.00, 11200.00),
('oi_02', 'PO-2215', 'CH-ORSL-200ML', 200, 0, 35.00, 7000.00),
('oi_03', 'PO-2216', 'DB-HONEY-500G', 80, 0, 245.00, 19600.00),
('oi_04', 'PO-2217', 'GC-HIT-400ML', 140, 140, 230.00, 32200.00)
ON CONFLICT (id) DO NOTHING;

-- 6. Invoices
INSERT INTO invoices (id, order_id, retailer_id, amount, status, due_date, created_at) VALUES
('INV-8801', 'PO-2214', 'ret_01', 12400.00, 'pending', CURRENT_DATE + INTERVAL '15 days', CURRENT_TIMESTAMP - INTERVAL '2 days'),
('INV-8750', 'PO-2200', 'ret_03', 21500.00, 'overdue', CURRENT_DATE - INTERVAL '35 days', CURRENT_TIMESTAMP - INTERVAL '65 days'),
('INV-8610', 'PO-2150', 'ret_03', 21000.00, 'bad_debt', CURRENT_DATE - INTERVAL '70 days', CURRENT_TIMESTAMP - INTERVAL '100 days')
ON CONFLICT (id) DO NOTHING;

-- 7. Purchase Orders & Goods Receipts (Manufacturer Inbound)
INSERT INTO purchase_orders (id, manufacturer_id, sku, ordered_qty, status, auto_generated, estimated_arrival, created_at) VALUES
('PO-MFG-901', 'mfg_02', 'CH-NICO-4MG', 100, 'dispatched', TRUE, CURRENT_DATE + INTERVAL '2 days', CURRENT_TIMESTAMP - INTERVAL '1 day'),
('PO-MFG-902', 'mfg_01', 'GC-SOAP-75G', 200, 'sent', FALSE, CURRENT_DATE + INTERVAL '4 days', CURRENT_TIMESTAMP - INTERVAL '3 hours')
ON CONFLICT (id) DO NOTHING;

INSERT INTO goods_receipts (id, po_id, sku, ordered_qty, received_qty, discrepancy, status, verified_by, received_date) VALUES
('gr_1001', 'PO-MFG-901', 'CH-NICO-4MG', 100, 100, 0, 'verified', 'Warehouse Manager Ramesh', CURRENT_TIMESTAMP - INTERVAL '1 day'),
('gr_1002', 'PO-MFG-902', 'GC-SOAP-75G', 200, 185, -15, 'pending', NULL, CURRENT_TIMESTAMP)
ON CONFLICT (id) DO NOTHING;

-- 8. Exceptions
INSERT INTO exceptions (id, order_id, retailer_id, requested_by, reason, amount, status, approved_by, approved_at, created_at) VALUES
('EX-401', 'PO-2216', 'ret_03', 'Raghavendra Rao (Retailer)', '4-year loyal retailer, bank RTGS transfer initiated — transaction ID TXN998241', 21000.00, 'pending', NULL, NULL, CURRENT_TIMESTAMP - INTERVAL '2 hours')
ON CONFLICT (id) DO NOTHING;

-- 9. Damaged Return Requests
INSERT INTO return_requests (id, retailer_id, sku, quantity, reason, status, reported_date) VALUES
('RMA-101', 'ret_01', 'GC-SOAP-75G', 12, 'Crushed outer packaging during transit', 'verified', CURRENT_TIMESTAMP - INTERVAL '3 days'),
('RMA-102', 'ret_04', 'GC-HIT-400ML', 5, 'Faulty nozzle spray mechanism', 'batched', CURRENT_TIMESTAMP - INTERVAL '5 days')
ON CONFLICT (id) DO NOTHING;

-- 10. Discount Rules & Coupons
INSERT INTO discount_rules (id, min_age_days, max_age_days, discount_percent, description) VALUES
('dr_1', 0, 30, 0.00, 'Standard Fresh Stock'),
('dr_2', 31, 60, 5.00, '5% Aging Stock Incentive'),
('dr_3', 61, 90, 12.00, '12% Fast Clearance Coupon'),
('dr_4', 91, 999, 20.00, '20% Critical Aging Clearance')
ON CONFLICT (id) DO NOTHING;

INSERT INTO coupons (code, sku, discount_percent, min_order_qty, valid_from, valid_to, is_active) VALUES
('HIT-CLEAR-12', 'GC-HIT-400ML', 12.00, 10, CURRENT_DATE - INTERVAL '5 days', CURRENT_DATE + INTERVAL '25 days', TRUE)
ON CONFLICT (code) DO NOTHING;

-- 11. Document Chunks for RAG Assistant Grounded Context
INSERT INTO document_chunks (id, source_doc, section_title, manufacturer_id, chunk_text) VALUES
('doc_01', 'Distributor Policy Manual 2026.pdf', 'Return & Exchange Policy', 'mfg_01', 'Godrej Consumer Products damaged goods policy: Retailers may report damaged units within 72 hours of delivery. Damaged units with verified batch numbers are batch-shipped back to Godrej warehouse every Friday. Credit notes are issued to distributor within 5 working days of batch receipt.'),
('doc_02', 'Pharma Storage SOP v4.pdf', 'Temperature & Aging Storage Rules', 'mfg_02', 'Cipla Health storage guidelines: ORS and Nicotex products must be stored in cool dry area below 25°C. Stock aging past 60 days must trigger automated promotional coupons to clear inventory before reaching 75% of total shelf life.'),
('doc_03', 'ChannelPro Operational Guidelines.pdf', 'Payment Gated Dispatch Protocol', NULL, 'Payment Gate Protocol: Orders from prepaid retailers remain in Held status until payment proof is verified. Credit limit breaches require explicit Exception Approval by a Distributor Manager with recorded rationale.')
ON CONFLICT (id) DO NOTHING;

-- 12. DEMO-ONLY Users (passwords are for public portfolio demo only; never reuse elsewhere)
-- Passwords:
--   distributor@channelpro.demo  -> DemoDist!2026
--   retailer@channelpro.demo     -> DemoRetail!2026
--   warehouse@channelpro.demo    -> DemoWh!2026
--   manufacturer@channelpro.demo -> DemoMfg!2026
INSERT INTO users (id, name, email, password_hash, role, retailer_id, manufacturer_id, is_demo) VALUES
('usr_dist_01', 'Shree Ganesh Distributor (DEMO)', 'distributor@channelpro.demo', '$2b$10$QkpUlfjsj3u/neleVZRkBeBHrhJ/YtB0mx/W20S7T4bS4B3Ns0tye', 'distributor', NULL, NULL, TRUE),
('usr_ret_01', 'Sri Krishna Stores (DEMO)', 'retailer@channelpro.demo', '$2b$10$qTmLsIydnDQsblwK2iCD3u1ZsXjy6VJExqRGphJ6LSRDnrsIg4O0S', 'retailer', 'ret_01', NULL, TRUE),
('usr_wh_01', 'Central Depot Warehouse (DEMO)', 'warehouse@channelpro.demo', '$2b$10$5EN3LhtnqmR/nqOl/uXvjOjDXdOV/CyPZQ91Yt8.yjWV6eF7W92wW', 'warehouse_staff', NULL, NULL, TRUE),
('usr_mfg_01', 'Godrej Consumer Products (DEMO)', 'manufacturer@channelpro.demo', '$2b$10$ogTf27SSiZYE0yHa.x09nuUPububtTwbRSmbWSelUaftJXkP2Lhwa', 'manufacturer', NULL, 'mfg_01', TRUE)
ON CONFLICT (id) DO NOTHING;
