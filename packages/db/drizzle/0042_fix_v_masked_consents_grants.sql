-- Migration: 0042_fix_v_masked_consents_grants.sql
-- R1-HOTFIX: Cap quyen chi doc SELECT tren bang consents cho chu so huu view v_masked_consents (shd_auth_admin)
-- Khong cap bat ky quyen ghi INSERT / UPDATE / DELETE truc tiep nao (bao toan 100% INV-34 Zero-Direct-Write).
-- Da kiem cheo toan bo 10 security views: 9/10 views khac hoat dong binh thuong; chi v_masked_consents thieu quyen nay.

GRANT SELECT ON TABLE "consents" TO shd_auth_admin;
GRANT SELECT ON TABLE "v_masked_consents" TO shd_staff_api, shd_app, shd_worker, shd_readonly;
