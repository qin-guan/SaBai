-- Apply to the legacy/upstream database before deploying with UpstreamSync enabled.
-- No historical answers are changed.
ALTER TYPE public.dental_brushing_frequency ADD VALUE IF NOT EXISTS 'twice a day';
