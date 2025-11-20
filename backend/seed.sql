-- Seed data for initial users
-- Admin user: admin@example.com / admin123
-- Regular user: user@example.com / user123
-- WARNING: Passwords are plain text for MVP prototype ONLY!

INSERT INTO users (email, password, role, name) VALUES
('admin@example.com', 'admin123', 'admin', 'System Administrator'),
('user@example.com', 'user123', 'user', 'Standard User');
