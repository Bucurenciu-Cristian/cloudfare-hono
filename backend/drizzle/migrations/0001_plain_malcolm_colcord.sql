CREATE TABLE `check_ins` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`session_id` integer NOT NULL,
	`client_user_id` integer NOT NULL,
	`interval_number` integer NOT NULL,
	`deadline_at` text NOT NULL,
	`checked_in_at` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`client_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`admin_user_id` integer NOT NULL,
	`interval_minutes` integer NOT NULL,
	`status` text DEFAULT 'waiting' NOT NULL,
	`started_at` text,
	`ended_at` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`admin_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `user_devices` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`device_id` text NOT NULL,
	`expo_push_token` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_devices_device_id_unique` ON `user_devices` (`device_id`);
--> statement-breakpoint
-- Performance indexes for sessions
CREATE INDEX idx_sessions_status ON sessions(status);
--> statement-breakpoint
CREATE INDEX idx_sessions_admin ON sessions(admin_user_id);
--> statement-breakpoint
-- Performance indexes for check_ins
CREATE INDEX idx_checkins_session ON check_ins(session_id);
--> statement-breakpoint
CREATE INDEX idx_checkins_client ON check_ins(client_user_id);
--> statement-breakpoint
CREATE INDEX idx_checkins_status ON check_ins(status);
--> statement-breakpoint
CREATE INDEX idx_checkins_deadline ON check_ins(deadline_at);
--> statement-breakpoint
-- Performance index for device lookup
CREATE INDEX idx_devices_user ON user_devices(user_id);