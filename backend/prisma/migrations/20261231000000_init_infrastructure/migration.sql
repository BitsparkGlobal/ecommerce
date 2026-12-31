-- CreateTable
CREATE TABLE `infrastructure_checks` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `verification_id` VARCHAR(128) NOT NULL,
    `status` VARCHAR(32) NOT NULL DEFAULT 'ok',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `infrastructure_checks_verification_id_key`(`verification_id`),
    INDEX `infrastructure_checks_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci ENGINE=InnoDB;
