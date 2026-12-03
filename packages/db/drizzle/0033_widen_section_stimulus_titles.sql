-- Migration: 0033_widen_section_stimulus_titles.sql
-- Mở rộng sections.title (từng là varchar(128)) và stimuli.title (từng là varchar(255)) sang text
-- để hỗ trợ tiêu đề/đoạn trích dài trên bộ đề Goethe B1 & ÖSD B1 chuẩn.

ALTER TABLE sections
  ALTER COLUMN title TYPE text;

ALTER TABLE stimuli
  ALTER COLUMN title TYPE text;
