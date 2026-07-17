# Manage Orders Script Guide

A simple Node.js script to manually manage (create/delete) orders and drafts for testing.

## Prerequisites
Ensure your `.env.local` file has both `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_KEY`.

## Usage

Run the script from the root directory:

```bash
node manage-orders.mjs <command> <orgId> [count]
```

### Commands

1. **Delete All Orders & Drafts**
   Deletes everything for the given organization.
   ```bash
   node manage-orders.mjs delete-all <orgId>
   ```

2. **Create Manual Orders**
   Generates test orders (defaults to 5 if count is omitted).
   ```bash
   node manage-orders.mjs create-manual <orgId> 10
   ```

3. **Create Draft Orders**
   Generates test draft orders (defaults to 3 if count is omitted).
   ```bash
   node manage-orders.mjs create-drafts <orgId> 5
   ```
