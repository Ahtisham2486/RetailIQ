# Retail/Tenancy Decision

## Decision

The current account model should remain a single-store owner account. Multi-store/team tenancy is a
planned phase, not an immediate schema change.

## Why

- Every persistent record is currently owner-scoped, which is a clean foundation for one store per account.
- The UI and workflows expose one signed-in store owner and do not model roles, invitations, stores, or locations.
- A team/multi-store migration would affect nearly every owner query, index, JWT/session, report, import,
  purchase order, forecast, audit log, and authorization rule.
- Such a migration should not be speculative: the product should first confirm business requirements
  such as store count, role matrix, shared inventory, cross-location transfers, and warehouse visibility.

## When to implement

Implement tenant/team support before:

- one login manages multiple physical stores;
- multiple staff users need different permissions;
- centrally managed inventory/purchasing is shared across locations;
- store-specific analytics need cross-store consolidation.

Recommended target model:

- `Organization`
- `OrganizationMember` with roles
- `Store` belonging to organization
- every tenant record keyed by `organizationId`
- operational records additionally keyed by `storeId` where location-specific

## Short-term control

Keep owner-scoped isolation and do not add partial team UI or “organization” concepts until the full
authorization and data model migration is planned. Existing owner records can later be mapped into a
default organization/store during an explicit migration.
