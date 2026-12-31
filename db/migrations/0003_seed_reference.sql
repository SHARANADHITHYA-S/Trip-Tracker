INSERT INTO currencies (code, name, minor_digits) VALUES
  ('INR', 'Indian Rupee', 2), ('USD', 'US Dollar', 2), ('EUR', 'Euro', 2),
  ('GBP', 'Pound Sterling', 2), ('JPY', 'Japanese Yen', 0), ('KWD', 'Kuwaiti Dinar', 3);

INSERT INTO expense_categories (trip_id, name) VALUES
  (NULL, 'Food'), (NULL, 'Stay'), (NULL, 'Transport'), (NULL, 'Activities'), (NULL, 'Shopping'), (NULL, 'Other');
