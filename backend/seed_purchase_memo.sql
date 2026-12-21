-- Seed Supplier Bright / SSG and Purchase Memo 716363-26112114116682
INSERT OR IGNORE INTO suppliers (id, name, shop, phone, address, opening_due, current_due)
VALUES (1, 'Bright / SSG (Jamil Traders)', 'Sherpur-L Point', '01818116060', 'Sherpur-L', 0, 0);

INSERT INTO purchases (
  memo_no, supplier_id, supplier_name, date, subtotal, group_discount_total,
  net_amount, extra_deduction_1_label, extra_deduction_1_amount,
  extra_deduction_2_label, extra_deduction_2_amount, final_payable,
  allocation_factor, paid_amount, due_amount, account_id, notes
) VALUES (
  '716363-26112114116682', 1, 'Bright / SSG (Jamil Traders)', '2026-11-26',
  33364.00, 5675.90, 27688.10, 'GLS commission', 220.00, '3%', 824.00,
  26644.10, 0.962294, 26644.00, 0.10, 1, 'SSG Order Challan (Paid 30-11-26)'
);
