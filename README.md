# Project PAB

Project PAB is a mobile companion app and browser coding workspace. The Supabase backend is deployed to project `nvyookkankqhazmdkvuh`.

## Backend deployment
- Database migration: `supabase/migrations/202611290001_pab_core.sql`
- Edge Function: `create-session`
- Edge Function: `join-session`

## Current status
The Supabase database schema and both Edge Functions have been deployed. The complete React/Vite website and Expo Android application source still need to be committed to this repository before the website and APK build can be published.

## Supabase client configuration
Project URL: `https://nvyookkankqhazmdkvuh.supabase.co`

Use the public publishable key from Supabase Dashboard → Project Settings → API Keys. Never put a service-role key in browser or Android app code.

## Important
Before allowing public session-code sharing, add request rate limiting to `join-session` and test the RLS policies with separate user accounts. Enable Anonymous Sign-Ins in Supabase Authentication settings if the app uses anonymous accounts.
