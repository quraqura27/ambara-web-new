create table air_booking_airports (
  country_code text not null check (country_code ~ '^[A-Z]{2}$'),
  city_key text not null,
  city text not null,
  iata text not null check (iata ~ '^[A-Z]{3}$'),
  primary key (country_code, city_key)
);

insert into air_booking_airports (country_code, city_key, city, iata) values
  ('ID', 'jakarta', 'Jakarta', 'CGK'),
  ('ID', 'surabaya', 'Surabaya', 'SUB'),
  ('ID', 'denpasar', 'Denpasar', 'DPS'),
  ('ID', 'medan', 'Medan', 'KNO'),
  ('ID', 'makassar', 'Makassar', 'UPG'),
  ('ID', 'balikpapan', 'Balikpapan', 'BPN'),
  ('ID', 'batam', 'Batam', 'BTH');

create table air_bookings (
  id uuid primary key default gen_random_uuid(),
  customer_id integer not null references customers(id),
  submission_key uuid not null,
  tracking_number text not null unique check (tracking_number ~ '^AA[0-9]{2}-[A-Z0-9]{4}-[A-Z0-9]{4}$'),
  status text not null default 'submitted' check (status in ('submitted', 'in_review', 'confirmed', 'rejected')),
  pickup jsonb not null,
  delivery jsonb not null,
  ready_date date not null,
  commodity text not null,
  cargo_type text not null,
  pieces integer not null check (pieces between 1 and 999),
  original_pieces integer not null check (original_pieces between 1 and 999),
  weight_kg numeric not null check (weight_kg > 0),
  dimensions_cm jsonb not null,
  handling_instructions text,
  origin_iata text,
  destination_iata text,
  rejection_reason text,
  internal_note text,
  revision integer not null default 1,
  label_version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (customer_id, submission_key)
);
create index air_bookings_status_created_idx on air_bookings (status, created_at desc);
create index air_bookings_customer_created_idx on air_bookings (customer_id, created_at desc);

create table air_booking_attachments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references air_bookings(id) on delete cascade,
  object_key text not null unique,
  file_name text not null,
  mime_type text not null,
  file_size integer not null check (file_size > 0)
);
create index air_booking_attachments_booking_idx on air_booking_attachments (booking_id);

alter table shipments add column air_booking_id uuid references air_bookings(id);
create unique index shipments_air_booking_unique_idx on shipments (air_booking_id) where air_booking_id is not null;
create index shipments_normalized_tracking_idx on shipments (upper(btrim(tracking_number)));
create index shipments_normalized_internal_tracking_idx on shipments (upper(btrim(internal_tracking_no)));

-- Both writers take the same transaction lock before reading the other table.
-- Existing shipments keep their historical numbers, including legacy aliases.
create function reserve_air_booking_tracking() returns trigger language plpgsql as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.tracking_number, 8821));
  if exists (
    select 1 from shipments
    where upper(btrim(tracking_number)) = new.tracking_number
       or upper(btrim(internal_tracking_no)) = new.tracking_number
  ) then
    raise exception 'Booking tracking number already belongs to a shipment' using errcode = '23505';
  end if;
  return new;
end;
$$;
create trigger air_bookings_reserve_tracking before insert on air_bookings
for each row execute function reserve_air_booking_tracking();

create function guard_air_booking_shipment_tracking() returns trigger language plpgsql as $$
declare
  code text;
  reserved air_bookings%rowtype;
begin
  if tg_op = 'UPDATE' then
    if old.air_booking_id is distinct from new.air_booking_id
       or (old.air_booking_id is not null and
          (old.tracking_number is distinct from new.tracking_number
           or old.internal_tracking_no is distinct from new.internal_tracking_no
           or old.customer_id is distinct from new.customer_id)) then
      raise exception 'A booking shipment keeps its customer and reserved tracking number' using errcode = '23514';
    end if;
    if old.tracking_number is not distinct from new.tracking_number
       and old.internal_tracking_no is not distinct from new.internal_tracking_no then
      return new;
    end if;
  end if;

  for code in
    select distinct value
    from unnest(array[upper(btrim(new.tracking_number)), upper(btrim(new.internal_tracking_no))]) as codes(value)
    where value ~ '^AA[0-9]{2}-[A-Z0-9]{4}-[A-Z0-9]{4}$'
    order by value
  loop
    perform pg_advisory_xact_lock(hashtextextended(code, 8821));
    if exists (select 1 from air_bookings where tracking_number = code and id is distinct from new.air_booking_id) then
      raise exception 'Tracking number is reserved by a client booking' using errcode = '23505';
    end if;
  end loop;

  if new.air_booking_id is not null then
    select * into reserved from air_bookings where id = new.air_booking_id for update;
    if not found or reserved.status not in ('submitted', 'in_review')
       or new.customer_id is distinct from reserved.customer_id
       or new.tracking_number is distinct from reserved.tracking_number
       or new.internal_tracking_no is distinct from reserved.tracking_number
       or new.service_type is distinct from 'DTD'
       or new.total_pcs is distinct from reserved.pieces
       or new.origin_iata is distinct from reserved.origin_iata
       or new.destination_iata is distinct from reserved.destination_iata
       or reserved.origin_iata is null or reserved.destination_iata is null then
      raise exception 'Booking details have changed or booking is closed' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
create trigger shipments_guard_air_booking_tracking
before insert or update of air_booking_id, tracking_number, internal_tracking_no, customer_id on shipments
for each row execute function guard_air_booking_shipment_tracking();

create function confirm_air_booking_from_shipment() returns trigger language plpgsql as $$
begin
  update air_bookings
     set status = 'confirmed', revision = revision + 1, updated_at = now()
   where id = new.air_booking_id;
  return new;
end;
$$;
create trigger shipments_confirm_air_booking after insert on shipments
for each row when (new.air_booking_id is not null) execute function confirm_air_booking_from_shipment();

create function lock_air_booking_for_conversion(booking uuid, expected_revision integer) returns boolean
language plpgsql as $$
declare
  code text;
begin
  select tracking_number into code from air_bookings where id = booking;
  if not found then
    raise exception 'Booking no longer exists' using errcode = '23514';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(code, 8821));
  perform 1 from air_bookings
    where id = booking and revision = expected_revision and status in ('submitted', 'in_review')
    for update;
  if not found then
    raise exception 'Booking details have changed or booking is closed' using errcode = '23514';
  end if;
  return true;
end;
$$;

create function sync_air_booking_piece_count() returns trigger language plpgsql as $$
begin
  update air_bookings
     set pieces = new.total_pcs, label_version = label_version + 1, revision = revision + 1, updated_at = now()
   where id = new.air_booking_id;
  return new;
end;
$$;
create trigger shipments_sync_air_booking_pieces after update of total_pcs on shipments
for each row when (new.air_booking_id is not null and old.total_pcs is distinct from new.total_pcs)
execute function sync_air_booking_piece_count();
