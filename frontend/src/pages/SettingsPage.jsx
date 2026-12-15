import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { authApi } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { Button, Card, ErrorAlert, Input } from '../components/ui.jsx';

export function SettingsPage() {
  const { user, setUser, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [profileStatus, setProfileStatus] = useState({ error: '', success: '' });
  const [passwordStatus, setPasswordStatus] = useState({ error: '', success: '' });

  const profileForm = useForm({
    defaultValues: { name: user?.name || '' },
  });

  const passwordForm = useForm({
    defaultValues: { currentPassword: '', newPassword: '' },
  });

  const onProfileSubmit = async (values) => {
    setProfileStatus({ error: '', success: '' });
    try {
      const res = await authApi.updateProfile(values);
      setUser(res.data.user);
      setProfileStatus({ error: '', success: 'Profile updated successfully.' });
    } catch (err) {
      setProfileStatus({ error: err.message, success: '' });
    }
  };

  const onPasswordSubmit = async (values) => {
    setPasswordStatus({ error: '', success: '' });
    try {
      await authApi.changePassword(values);
      passwordForm.reset();
      setPasswordStatus({ error: '', success: 'Password changed successfully.' });
    } catch (err) {
      setPasswordStatus({ error: err.message, success: '' });
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage your profile, password, and dashboard theme.
        </p>
      </div>

      <Card className="p-6">
        <h2 className="text-sm font-semibold">Profile</h2>
        <form onSubmit={profileForm.handleSubmit(onProfileSubmit)} className="mt-4 space-y-4">
          {profileStatus.error && <ErrorAlert message={profileStatus.error} />}
          {profileStatus.success && (
            <p className="text-xs text-emerald-500">{profileStatus.success}</p>
          )}
          <Input label="Email" value={user?.email || ''} disabled />
          <Input
            label="Full Name"
            required
            {...profileForm.register('name', { required: true, minLength: 2 })}
          />
          <Button type="submit" loading={profileForm.formState.isSubmitting}>
            Save Profile
          </Button>
        </form>
      </Card>

      <Card className="p-6">
        <h2 className="text-sm font-semibold">Change Password</h2>
        <form onSubmit={passwordForm.handleSubmit(onPasswordSubmit)} className="mt-4 space-y-4">
          {passwordStatus.error && <ErrorAlert message={passwordStatus.error} />}
          {passwordStatus.success && (
            <p className="text-xs text-emerald-500">{passwordStatus.success}</p>
          )}
          <Input
            label="Current Password"
            type="password"
            required
            {...passwordForm.register('currentPassword', { required: true })}
          />
          <Input
            label="New Password"
            type="password"
            required
            {...passwordForm.register('newPassword', { required: true, minLength: 8 })}
          />
          <Button type="submit" loading={passwordForm.formState.isSubmitting}>
            Update Password
          </Button>
        </form>
      </Card>

      <Card className="flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <h2 className="text-sm font-semibold">Appearance & Session</h2>
          <p className="text-xs text-slate-500">Current theme: {theme}</p>
        </div>
        <div className="flex items-center gap-3">
          <Button type="button" variant="secondary" onClick={toggleTheme}>
            Switch to {theme === 'dark' ? 'Light' : 'Dark'} Mode
          </Button>
          <Button type="button" variant="danger" onClick={logout}>
            Sign Out
          </Button>
        </div>
      </Card>
    </div>
  );
}
