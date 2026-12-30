ALTER TABLE order_status_history ADD INDEX demand_range(store_id,to_state,created_at,order_item_id)
