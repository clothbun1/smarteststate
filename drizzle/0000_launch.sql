CREATE TABLE IF NOT EXISTS guest (id TEXT PRIMARY KEY, name TEXT, avatar INTEGER, seen INTEGER, stats TEXT DEFAULT '{}', budget INTEGER DEFAULT 0, windowStart INTEGER DEFAULT 0);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS online ON guest(seen);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS arena (id TEXT PRIMARY KEY, a TEXT, b TEXT, region INTEGER, category TEXT, status TEXT, changed INTEGER, rev INTEGER, data TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS lobby ON arena(status,category,changed);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS cleanup ON arena(changed);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS ranking (id INTEGER PRIMARY KEY, rating INTEGER, games INTEGER, wins INTEGER, correct INTEGER);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS daily (day TEXT PRIMARY KEY,category TEXT,deck TEXT);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS entry (day TEXT, guest TEXT, region INTEGER,score INTEGER,correct INTEGER, PRIMARY KEY(day,guest));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS enquiry (id INTEGER PRIMARY KEY,day TEXT,company TEXT,email TEXT,slot TEXT,brief TEXT,status TEXT DEFAULT 'new',guest TEXT);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS campaign (id INTEGER PRIMARY KEY,slot TEXT,brand TEXT,headline TEXT,cta TEXT,url TEXT,start TEXT,end TEXT,fee INTEGER,paid INTEGER DEFAULT 0,paused INTEGER DEFAULT 0);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS metrics (campaign INTEGER,day TEXT,viewer TEXT,metric TEXT, PRIMARY KEY(campaign,day,viewer,metric));

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS chat_nonce (guest TEXT PRIMARY KEY, nonce TEXT, expires INTEGER);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS chat_session (guest TEXT PRIMARY KEY, token TEXT, subject TEXT, expires INTEGER);
