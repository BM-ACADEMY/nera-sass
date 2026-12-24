import React from 'react';
import { Figures } from './layout/PageKit';
import { userType } from '../utils/roles';

const StatsCards = ({ users = [], tenants = [], loading }) => {
  const count = (kinds) => users.filter((u) => kinds.includes(userType(u).key)).length;
  const suspended = tenants.filter((t) => t.status === 'suspended').length;
  const connected = tenants.filter((t) => t.brand?.phone_number_id).length;
  return (
    <Figures loading={loading} rows={[
      { label: 'Workspaces', value: tenants.length, hint: suspended ? `${suspended} suspended` : 'None suspended' },
      { label: 'WhatsApp connected', value: connected, hint: `${tenants.length - connected} not connected` },
      { label: 'Customer logins', value: count(['customer']) },
      { label: 'Admin and staff', value: count(['admin', 'staff']) },
    ]} />
  );
};

export default StatsCards;
