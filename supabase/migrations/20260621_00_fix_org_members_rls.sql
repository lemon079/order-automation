-- Create non-ambiguous security definer helper function to check organization membership without RLS recursion
CREATE OR REPLACE FUNCTION public.check_user_in_org(org_id uuid, member_id uuid)
RETURNS boolean AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.organization_members
    WHERE organization_id = org_id AND user_id = member_id
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Drop broken recursive policy
DROP POLICY IF EXISTS "members_see_org_members" ON public.organization_members;

-- Create clean non-recursive policy using helper function
CREATE POLICY "members_see_org_members" ON public.organization_members
  FOR SELECT USING (
    public.check_user_in_org(organization_id, auth.uid())
  );

-- Grant permissions to authenticated and service_role
GRANT SELECT, INSERT, UPDATE, DELETE ON public.organization_members TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.organizations TO authenticated, service_role;
GRANT SELECT ON public.organization_members TO anon;
GRANT SELECT ON public.organizations TO anon;
