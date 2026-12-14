CREATE TABLE `budgets` (
	`id` text PRIMARY KEY NOT NULL,
	`category_id` text NOT NULL,
	`limit_amount` real NOT NULL,
	`month` text NOT NULL,
	`updated_at` text NOT NULL,
	`is_synced` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `categories` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`icon` text DEFAULT 'circle-dot' NOT NULL,
	`is_default` integer DEFAULT 0 NOT NULL,
	`updated_at` text NOT NULL,
	`is_synced` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `debts_and_bills` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`title` text NOT NULL,
	`amount` real NOT NULL,
	`due_date` text,
	`status` text DEFAULT 'UNPAID' NOT NULL,
	`notification_id` text,
	`updated_at` text NOT NULL,
	`is_synced` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `saving_goal_contributions` (
	`id` text PRIMARY KEY NOT NULL,
	`goal_id` text NOT NULL,
	`amount` real NOT NULL,
	`note` text,
	`date` text NOT NULL,
	`updated_at` text NOT NULL,
	`is_synced` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`goal_id`) REFERENCES `saving_goals`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `saving_goals` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`target_amount` real NOT NULL,
	`current_amount` real DEFAULT 0 NOT NULL,
	`deadline` text,
	`updated_at` text NOT NULL,
	`is_synced` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`amount` real NOT NULL,
	`wallet_id` text NOT NULL,
	`to_wallet_id` text,
	`category_id` text,
	`note` text,
	`date` text NOT NULL,
	`source` text DEFAULT 'APP' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`is_synced` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`wallet_id`) REFERENCES `wallets`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`to_wallet_id`) REFERENCES `wallets`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `wallets` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`balance` real DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`is_synced` integer DEFAULT 0 NOT NULL
);
