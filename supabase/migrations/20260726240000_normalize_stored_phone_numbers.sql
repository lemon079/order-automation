-- Canonicalise every stored phone number to E.164.
--
-- Form-written columns (drivers, businesses, support_requests.callback_phone)
-- were already normalised on the way in. The WhatsApp agent was not: it wrote
-- `customer_phone` exactly as the customer said it, so orders held "03001234567"
-- while every other table held "+923001234567".
--
-- Two silent failures came from that mismatch:
--   * escalate_to_support looks up the customer's active order with
--     `customer_phone = <E.164 sender>`; against a national-form row it matched
--     nothing, so "flag the active order as needs_attention" quietly did nothing.
--   * the customers upsert keys on phone_number, so the same person saying
--     "0300…" once and "+92 300…" the next time became two customers with split
--     history.
--
-- Mirrors normalizePhone() in packages/shared/src/phone: strip a whatsapp:
-- prefix and non-digits, then map the Pakistani spellings onto +92. Anything
-- that does not resolve to a plausible E.164 string is left untouched rather
-- than mangled.
create or replace function public.pg_temp_normalize_phone(p text)
returns text
language plpgsql
immutable
as $$
declare
  raw    text;
  digits text;
  result text;
begin
  if p is null or btrim(p) = '' then
    return p;
  end if;

  raw := btrim(regexp_replace(p, '^whatsapp:', '', 'i'));
  digits := regexp_replace(raw, '\D', '', 'g');

  if digits = '' then
    return p;
  end if;

  if left(raw, 1) = '+' then
    result := '+' || digits;
  elsif left(digits, 2) = '92' then
    result := '+' || digits;
  elsif left(digits, 1) = '0' then
    result := '+92' || substr(digits, 2);
  elsif digits ~ '^3\d{9}$' then
    result := '+92' || digits;
  else
    result := '+' || digits;
  end if;

  -- Same E.164 guard as the TypeScript version; unparseable input is preserved.
  if result ~ '^\+[1-9]\d{6,14}$' then
    return result;
  end if;
  return p;
end;
$$;

update public.orders
   set customer_phone = public.pg_temp_normalize_phone(customer_phone)
 where customer_phone is distinct from public.pg_temp_normalize_phone(customer_phone);

update public.orders
   set pickup_contact_phone = public.pg_temp_normalize_phone(pickup_contact_phone)
 where pickup_contact_phone is distinct from public.pg_temp_normalize_phone(pickup_contact_phone);

update public.orders
   set dropoff_contact_phone = public.pg_temp_normalize_phone(dropoff_contact_phone)
 where dropoff_contact_phone is distinct from public.pg_temp_normalize_phone(dropoff_contact_phone);

update public.customers
   set phone_number = public.pg_temp_normalize_phone(phone_number)
 where phone_number is distinct from public.pg_temp_normalize_phone(phone_number)
   and not exists (
     select 1
       from public.customers c2
      where c2.business_id = customers.business_id
        and c2.id <> customers.id
        and (
          c2.phone_number = public.pg_temp_normalize_phone(customers.phone_number)
          or (
            public.pg_temp_normalize_phone(c2.phone_number) = public.pg_temp_normalize_phone(customers.phone_number)
            and c2.id < customers.id
          )
        )
   );

update public.support_requests
   set customer_phone = public.pg_temp_normalize_phone(customer_phone)
 where customer_phone is distinct from public.pg_temp_normalize_phone(customer_phone);

update public.support_requests
   set callback_phone = public.pg_temp_normalize_phone(callback_phone)
 where callback_phone is distinct from public.pg_temp_normalize_phone(callback_phone);

update public.drivers
   set phone_number = public.pg_temp_normalize_phone(phone_number)
 where phone_number is distinct from public.pg_temp_normalize_phone(phone_number);

update public.drivers
   set whatsapp_number = public.pg_temp_normalize_phone(whatsapp_number)
 where whatsapp_number is distinct from public.pg_temp_normalize_phone(whatsapp_number);

-- businesses.twilio_number deliberately keeps its "whatsapp:" channel prefix —
-- the inbound webhook matches the raw Twilio `To` value against it.

drop function public.pg_temp_normalize_phone(text);
