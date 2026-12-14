-- Sample data for the test project. Not for production.
insert into contacts (name, kinds) values
 ('JoshW-Eric', '{Staff}'), ('Brendan', '{Staff}'), ('David Vermilya', '{Staff}'), ('Dean', '{Staff}'), ('Kevin Nicholson', '{Staff}'),
 ('Pat Cole', '{"Outside agent"}'),
 ('Tony Asam', '{Contractor}'), ('Miguel', '{Contractor}'), ('Bright Builders', '{Contractor}'), ('Desert Rehab', '{Contractor}'), ('Coastal Rehab', '{Contractor}')
on conflict do nothing;

select add_property('2356 Crystal Pointe', 'Chino Hills', 'CA', '91709', '1032-541-31-0000', 'HU MAY', 'Riverside');
select add_property('4410 Alta Vista Ct', 'Rancho Cucamonga', 'CA', '91730', '0207-331-14-0000', 'Reyes Family Trust', 'San Bernardino');
select add_property('3271 N Stoddard Ave', 'San Bernardino', 'CA', '92405', '0145-262-09-0000', 'D. Alvarez', 'San Bernardino');
select add_property('3105 W Saguaro Dr', 'Phoenix', 'AZ', '85027', '210-45-117', 'K. Whitfield', 'Maricopa');
select add_property('7712 Oak Hollow Dr', 'Corona', 'CA', '92881', '0279-310-27-0000', 'Oak Hollow Trust', 'Riverside');
insert into opportunities (property_id, type, label, est_rehab)
select id, 'nts', 'NTS 1', 46000 from properties where street = '2356 Crystal Pointe';
insert into opportunities (property_id, type, label) select id, 'mls_offer', 'MLS offer' from properties where street = '3271 N Stoddard Ave';
insert into opportunities (property_id, type, label) select id, 'direct_offer', 'Direct offer' from properties where street = '3105 W Saguaro Dr';
