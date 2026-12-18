-- 0028: more offer statuses (listing offers). Safe to run more than once.
alter type offer_status add value if not exists 'first_backup';
alter type offer_status add value if not exists 'backup_2';
alter type offer_status add value if not exists 'backup_3';
alter type offer_status add value if not exists 'backup';
alter type offer_status add value if not exists 'escrow_fell_out';
alter type offer_status add value if not exists 'not_accepted';
alter type offer_status add value if not exists 'no_response_to_counter';
alter type offer_status add value if not exists 'not_countered_low_fha';
alter type offer_status add value if not exists 'not_countered_community';
alter type offer_status add value if not exists 'contingent';
alter type offer_status add value if not exists 'asked_to_resubmit';
alter type offer_status add value if not exists 'notified_property_bom';
