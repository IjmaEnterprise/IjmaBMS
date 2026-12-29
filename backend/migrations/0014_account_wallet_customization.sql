-- Add custom logo image and explicit wallet group (mfs vs sim) to accounts
ALTER TABLE accounts ADD COLUMN image_data TEXT NOT NULL DEFAULT '';
ALTER TABLE accounts ADD COLUMN wallet_group TEXT NOT NULL DEFAULT '';
