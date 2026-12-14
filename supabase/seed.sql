-- Sample data for the test project. Not for production.
insert into list_items (kind, value, sort) values
 ('area','Riv/SB',1),('area','Orange',2),('area','San Diego',3),('area','Phoenix',4),('area','Reno',5),
 ('lost_reason','Outbid',1),('lost_reason','Seller declined',2),('lost_reason','Withdrawn',3),('lost_reason','Failed inspection',4),('lost_reason','Financing',5),('lost_reason','Title issue',6),
 ('repair_category','Interior',1),('repair_category','Exterior',2),('repair_category','Roof',3),('repair_category','Plumbing',4),('repair_category','Electrical',5),('repair_category','HVAC',6),('repair_category','Landscape',7),
 ('document_type','Deed',1),('document_type','Insurance',2),('document_type','Disclosure',3),('document_type','Contract',4),('document_type','Invoice',5),('document_type','Permit',6)
on conflict do nothing;

insert into contacts (name, kinds) values
 ('JoshW-Eric', '{Staff}'), ('Brendan', '{Staff}'), ('David Vermilya', '{Staff}'), ('Dean', '{Staff}'), ('Kevin Nicholson', '{Staff}'),
 ('Pat Cole', '{"Outside agent"}'),
 ('Tony Asam', '{Contractor}'), ('Miguel', '{Contractor}'), ('Bright Builders', '{Contractor}'), ('Desert Rehab', '{Contractor}'), ('Coastal Rehab', '{Contractor}')
on conflict do nothing;

select add_property('2356 Crystal Pointe', 'Chino Hills', 'CA', '91709', '1032-541-31-0000', 'HU MAY', 'Riv/SB');
select add_property('4410 Alta Vista Ct', 'Rancho Cucamonga', 'CA', '91730', '0207-331-14-0000', 'Reyes Family Trust', 'Riv/SB');
select add_property('3271 N Stoddard Ave', 'San Bernardino', 'CA', '92405', '0145-262-09-0000', 'D. Alvarez', 'Riv/SB');
select add_property('3105 W Saguaro Dr', 'Phoenix', 'AZ', '85027', '210-45-117', 'K. Whitfield', 'Phoenix');
select add_property('7712 Oak Hollow Dr', 'Corona', 'CA', '92881', '0279-310-27-0000', 'Oak Hollow Trust', 'Riv/SB');
insert into opportunities (property_id, type, label, est_rehab)
select id, 'nts', 'NTS 1', 46000 from properties where street = '2356 Crystal Pointe';
insert into opportunities (property_id, type, label) select id, 'mls_offer', 'MLS offer' from properties where street = '3271 N Stoddard Ave';
insert into opportunities (property_id, type, label) select id, 'direct_offer', 'Direct offer' from properties where street = '3105 W Saguaro Dr';
