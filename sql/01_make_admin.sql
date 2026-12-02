-- Promote the Velora owner account to admin using the Auth email.
-- Confirm the SELECT result shows role = admin before testing the Admin tab.
update public.profiles
set role = 'admin'
where id = (
  select id from auth.users
  where lower(email) = lower('mishrarakesh04071@gmail.com')
);

select p.id, u.email, p.role
from public.profiles p
join auth.users u on u.id = p.id
where lower(u.email) = lower('mishrarakesh04071@gmail.com');
