ALTER TABLE product_variants ADD COLUMN available_qty DECIMAL(18,6) NOT NULL DEFAULT 0 CHECK(available_qty>=0)
