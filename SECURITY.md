# Security Guidelines for LiveSync-Pro

## Environment Variables Setup

This project uses environment variables to securely store sensitive credentials like Supabase API keys.

### Local Development

1. **Create a `.env` file** in the project root (this file is already in `.gitignore` and won't be committed):

```bash
cp .env.example .env
```

2. **Edit `.env`** and add your actual Supabase credentials:

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your_actual_anon_key_here
```

3. **Get your credentials** from your Supabase dashboard:
   - Go to https://app.supabase.com
   - Select your project
   - Navigate to **Settings → API**
   - Copy the **Project URL** and **anon/public key** (starts with `ey...`)

### Production Deployment (Netlify)

For production deployments, set environment variables in your hosting platform:

**Netlify:**
1. Go to **Site Settings → Environment Variables**
2. Add:
   - `VITE_SUPABASE_URL` = your Supabase project URL
   - `VITE_SUPABASE_ANON_KEY` = your Supabase anon key

## Security Best Practices

### ✅ Do:
- Store credentials in `.env` files (never commit them)
- Use environment variables for all sensitive data
- Regularly rotate API keys if they're exposed
- Enable Row Level Security (RLS) in Supabase
- Review Supabase security policies regularly

### ❌ Don't:
- Hardcode credentials in source code
- Commit `.env` files to Git
- Share credentials in chat/email
- Use production credentials in development
- Disable RLS policies without careful consideration

## What to Do If Credentials Are Exposed

If you accidentally commit credentials to Git:

1. **Immediately rotate the keys:**
   - Go to Supabase Dashboard → Settings → API
   - Click "Reset" to generate new keys
   - Update your `.env` file with new credentials

2. **Update production environment variables** with new keys

3. **Optional but recommended** - Clean Git history:
   ```bash
   # Use git-filter-repo or BFG Repo-Cleaner to remove sensitive data
   # Then force push (⚠️ coordinate with team first)
   ```

4. **Consider making the repository private** if it contains other sensitive information

## Row Level Security (RLS)

Ensure your Supabase tables have proper RLS policies:

```sql
-- Example: Users can only read/write their own projects
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own projects"
ON projects FOR SELECT
USING (auth.uid() = owner_id OR team_id IN (
  SELECT team_id FROM team_members WHERE user_id = auth.uid()
));

CREATE POLICY "Users can insert own projects"
ON projects FOR INSERT
WITH CHECK (auth.uid() = owner_id);
```

## Questions?

If you have security concerns or questions, please consult:
- [Supabase Security Best Practices](https://supabase.com/docs/guides/platform/security)
- [OWASP Security Guidelines](https://owasp.org/)
