# Database Schema — Cravely AI · Twiggy Genie

PostgreSQL schema reference for the production **Neon PostgreSQL** database.

- **`public` schema (18 tables):** Application schema managed via **Alembic** (`0001_initial_schema` → `0002_group_orders`, adding `group_orders` and `group_order_items`).
- **`neon_auth` schema (9 tables):** Default Neon-managed Auth tables. Cravely AI's FastAPI backend authenticates exclusively against `public.users` (Argon2id) and `public.api_tokens` (SHA-256 hashed revocable bearer tokens).

## ER Diagrams

### Application Schema (`public` — initial `0001` snapshot; `0002` adds `group_orders` & `group_order_items`)

![Cravely AI Public Schema ER Diagram](assets/schema-public.jpg)

### Neon-Managed Schema (`neon_auth` — 9 tables)

![Neon Auth Schema ER Diagram](assets/schema-neon-auth.jpg)

---

## Application Schema (`public`)

### `public.alembic_version`

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| version_num | character varying(32) | no | PK | |

### `public.api_tokens`

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| id | character varying(64) | no | PK | |
| user_id | character varying(64) | no | FK | public.users.id |
| token_hash | character varying(64) | no | | |
| token_type | character varying(20) | no | | |
| label | character varying(100) | no | | |
| expires_at | timestamp with time zone | no | | |
| revoked_at | timestamp with time zone | yes | | |
| last_used_at | timestamp with time zone | yes | | |
| created_at | timestamp with time zone | no | | |

### `public.cart_items`

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| id | character varying(64) | no | PK | |
| cart_id | character varying(64) | no | FK | public.carts.id |
| dish_id | character varying(16) | no | FK | public.dishes.id |
| quantity | integer | no | | |
| unit_price_snapshot | integer | no | | |

### `public.carts`

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| id | character varying(64) | no | PK | |
| user_id | character varying(64) | no | FK | public.users.id |
| restaurant_id | character varying(16) | yes | FK | public.restaurants.id |
| updated_at | timestamp with time zone | no | | |

### `public.chat_conversations`

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| id | character varying(64) | no | PK | |
| user_id | character varying(64) | no | FK | public.users.id |
| title | character varying(200) | no | | |
| created_at | timestamp with time zone | no | | |
| updated_at | timestamp with time zone | no | | |

### `public.chat_messages`

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| id | character varying(64) | no | PK | |
| conversation_id | character varying(64) | no | FK | public.chat_conversations.id |
| role | character varying(20) | no | | |
| content | text | no | | |
| tool_calls_json | json | no | | |
| provider | character varying(40) | yes | | |
| latency_ms | integer | yes | | |
| created_at | timestamp with time zone | no | | |

### `public.dishes`

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| id | character varying(16) | no | PK | |
| restaurant_id | character varying(16) | no | FK | public.restaurants.id |
| name | character varying(200) | no | | |
| veg_type | character varying(16) | no | | |
| jain_friendly | boolean | no | | |
| spice_level | integer | no | | |
| allergens | json | no | | |
| price | integer | no | | |
| prep_minutes | integer | no | | |
| rating | double precision | no | | |
| is_available | boolean | no | | |

### `public.favourites`

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| id | character varying(64) | no | PK | |
| user_id | character varying(64) | no | FK | public.users.id |
| restaurant_id | character varying(16) | no | FK | public.restaurants.id |
| created_at | timestamp with time zone | no | | |

### `public.group_orders` *(added in `0002_group_orders`)*

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| id | character varying(64) | no | PK | |
| share_code | character varying(32) | no | unique | |
| host_user_id | character varying(64) | no | FK | public.users.id |
| restaurant_id | character varying(16) | no | FK | public.restaurants.id |
| title | character varying(120) | no | | |
| status | character varying(20) | no | CHECK (`OPEN`/`LOCKED`/`CANCELLED`) | |
| expires_at | timestamp with time zone | no | | |
| created_at | timestamp with time zone | no | | |
| updated_at | timestamp with time zone | no | | |

### `public.group_order_items` *(added in `0002_group_orders`)*

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| id | character varying(64) | no | PK | |
| group_order_id | character varying(64) | no | FK | public.group_orders.id |
| participant_name | character varying(80) | no | | |
| dish_id | character varying(16) | no | FK | public.dishes.id |
| quantity | integer | no | CHECK (`1..20`) | |
| unit_price_snapshot | integer | no | | |
| created_at | timestamp with time zone | no | | |

### `public.guardrail_audit_logs`

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| id | character varying(64) | no | PK | |
| user_id | character varying(64) | yes | | |
| tool_name | character varying(64) | no | | |
| rule_code | character varying(64) | no | | |
| severity | character varying(16) | no | | |
| detail | text | no | | |
| created_at | timestamp with time zone | no | | |

### `public.order_confirmations`

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| id | character varying(64) | no | PK | |
| user_id | character varying(64) | no | FK | public.users.id |
| cart_id | character varying(64) | no | FK | public.carts.id |
| restaurant_id | character varying(16) | no | | |
| delivery_address | character varying(500) | no | | |
| cart_hash | character varying(64) | no | | |
| subtotal_inr | integer | no | | |
| delivery_fee_inr | integer | no | | |
| tax_inr | integer | no | | |
| total_inr | integer | no | | |
| eta_minutes | integer | no | | |
| requires_high_value_ack | boolean | no | | |
| high_value_acked | boolean | no | | |
| expires_at | timestamp with time zone | no | | |
| consumed_at | timestamp with time zone | yes | | |
| order_id | character varying(64) | yes | | |
| created_at | timestamp with time zone | no | | |

### `public.order_events`

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| id | character varying(64) | no | PK | |
| order_id | character varying(64) | no | FK | public.orders.id |
| from_status | character varying(32) | yes | | |
| to_status | character varying(32) | no | | |
| actor | character varying(32) | no | | |
| note | character varying(300) | yes | | |
| created_at | timestamp with time zone | no | | |

### `public.order_items`

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| id | character varying(64) | no | PK | |
| order_id | character varying(64) | no | FK | public.orders.id |
| dish_id | character varying(16) | no | | |
| dish_name_snapshot | character varying(200) | no | | |
| quantity | integer | no | | |
| unit_price_inr | integer | no | | |

### `public.orders`

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| id | character varying(64) | no | PK | |
| user_id | character varying(64) | no | FK | public.users.id |
| restaurant_id | character varying(16) | no | FK | public.restaurants.id |
| confirmation_id | character varying(64) | no | FK, unique | public.order_confirmations.id |
| delivery_address | character varying(500) | no | | |
| status | character varying(32) | no | | |
| subtotal_inr | integer | no | | |
| delivery_fee_inr | integer | no | | |
| tax_inr | integer | no | | |
| total_inr | integer | no | | |
| eta_minutes | integer | no | | |
| cancel_reason | character varying(300) | yes | | |
| placed_at | timestamp with time zone | no | | |
| updated_at | timestamp with time zone | no | | |

### `public.restaurants`

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| id | character varying(16) | no | PK | |
| name | character varying(200) | no | | |
| city | character varying(80) | no | | |
| cuisine | character varying(80) | no | | |
| raw_description | text | no | | |
| sanitized_description | text | no | | |
| injection_detected | boolean | no | | |
| injection_rules | json | no | | |
| lat | double precision | no | | |
| lng | double precision | no | | |
| rating | double precision | no | | |
| open_hours | character varying(40) | no | | |
| is_open | boolean | no | | |
| price_band | integer | no | | |

### `public.user_profiles`

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| user_id | character varying(64) | no | PK, FK | public.users.id |
| city | character varying(80) | no | | |
| address_line | character varying(500) | no | | |
| lat | double precision | no | | |
| lng | double precision | no | | |
| diet | character varying(20) | no | | |
| allergens | json | no | | |
| default_budget_inr | integer | no | | |
| updated_at | timestamp with time zone | no | | |

### `public.users`

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| id | character varying(64) | no | PK | |
| email | character varying(255) | no | | |
| password_hash | character varying(255) | no | | |
| name | character varying(120) | no | | |
| is_eval_user | boolean | no | | |
| created_at | timestamp with time zone | no | | |

---

## Neon-Managed Schema (`neon_auth`)

> Default schema provisioned by Neon Auth (not used directly by Cravely AI's FastAPI auth service).

### `neon_auth.account`

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| id | uuid | no | PK | |
| accountId | text | no | | |
| providerId | text | no | | |
| userId | uuid | no | FK | neon_auth.user.id |
| accessToken | text | yes | | |
| refreshToken | text | yes | | |
| idToken | text | yes | | |
| accessTokenExpiresAt | timestamp with time zone | yes | | |
| refreshTokenExpiresAt | timestamp with time zone | yes | | |
| scope | text | yes | | |
| password | text | yes | | |
| createdAt | timestamp with time zone | no | | |
| updatedAt | timestamp with time zone | no | | |

### `neon_auth.invitation`

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| id | uuid | no | PK | |
| organizationId | uuid | no | FK | neon_auth.organization.id |
| email | text | no | | |
| role | text | yes | | |
| status | text | no | | |
| expiresAt | timestamp with time zone | no | | |
| createdAt | timestamp with time zone | no | | |
| inviterId | uuid | no | FK | neon_auth.user.id |

### `neon_auth.jwks`

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| id | uuid | no | PK | |
| publicKey | text | no | | |
| privateKey | text | no | | |
| createdAt | timestamp with time zone | no | | |
| expiresAt | timestamp with time zone | yes | | |
| alg | text | yes | | |
| crv | text | yes | | |

### `neon_auth.member`

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| id | uuid | no | PK | |
| organizationId | uuid | no | FK | neon_auth.organization.id |
| userId | uuid | no | FK | neon_auth.user.id |
| role | text | no | | |
| createdAt | timestamp with time zone | no | | |

### `neon_auth.organization`

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| id | uuid | no | PK | |
| name | text | no | | |
| slug | text | no | unique | |
| logo | text | yes | | |
| createdAt | timestamp with time zone | no | | |
| metadata | text | yes | | |

### `neon_auth.project_config`

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| id | uuid | no | PK | |
| name | text | no | | |
| endpoint_id | text | no | unique | |
| created_at | timestamp with time zone | no | | |
| updated_at | timestamp with time zone | no | | |
| trusted_origins | jsonb | no | | |
| social_providers | jsonb | no | | |
| email_provider | jsonb | yes | | |
| email_and_password | jsonb | yes | | |
| allow_localhost | boolean | no | | |
| plugin_configs | jsonb | yes | | |
| webhook_config | jsonb | yes | | |
| auth_logs_export_enabled | boolean | yes | | |

### `neon_auth.session`

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| id | uuid | no | PK | |
| expiresAt | timestamp with time zone | no | | |
| token | text | no | unique | |
| createdAt | timestamp with time zone | no | | |
| updatedAt | timestamp with time zone | no | | |
| ipAddress | text | yes | | |
| userAgent | text | yes | | |
| userId | uuid | no | FK | neon_auth.user.id |
| impersonatedBy | text | yes | | |
| activeOrganizationId | text | yes | | |

### `neon_auth.user`

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| id | uuid | no | PK | |
| name | text | no | | |
| email | text | no | unique | |
| emailVerified | boolean | no | | |
| image | text | yes | | |
| createdAt | timestamp with time zone | no | | |
| updatedAt | timestamp with time zone | no | | |
| role | text | yes | | |
| banned | boolean | yes | | |
| banReason | text | yes | | |
| banExpires | timestamp with time zone | yes | | |

### `neon_auth.verification`

| Column | Type | Nullable | Key | References |
| --- | --- | --- | --- | --- |
| id | uuid | no | PK | |
| identifier | text | no | | |
| value | text | no | | |
| expiresAt | timestamp with time zone | no | | |
| createdAt | timestamp with time zone | no | | |
| updatedAt | timestamp with time zone | no | | |
