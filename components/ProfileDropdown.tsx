
import React from 'react';
import { Link } from 'react-router-dom';
import { User, LogOut, Lock } from 'lucide-react';
import { createUrl } from '../utils';
import { User as UserType } from '../data/mock';

interface ProfileDropdownProps {
  user: UserType;
  onSignOut: () => void;
  onNavigate: () => void;
  onChangePasswordClick: () => void;
}

const ProfileDropdown: React.FC<ProfileDropdownProps> = ({ user, onSignOut, onNavigate, onChangePasswordClick }) => {
  return (
    <div className="absolute top-full right-4 md:right-0 mt-2 w-56 bg-white rounded-2xl shadow-xl border border-gray-200 overflow-hidden z-50 animate-zoom-in">
      <div className="p-4 border-b border-gray-200">
        <p className="font-semibold text-gray-900 truncate">{user.name}</p>
        <p className="text-sm text-gray-500 truncate">@{user.username}</p>
      </div>
      <div className="py-2">
        <Link 
          to={createUrl('/profile/:username', { username: user.username })} 
          onClick={onNavigate}
          className="flex items-center w-full px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
        >
          <User className="w-4 h-4 mr-3" />
          View Profile
        </Link>
        <button 
          onClick={onChangePasswordClick}
          className="flex items-center w-full px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
        >
          <Lock className="w-4 h-4 mr-3" />
          Change Password
        </button>
        <div className="my-1 mx-2 h-px bg-gray-100" />
        <button 
          onClick={onSignOut}
          className="flex items-center w-full px-4 py-2 text-sm text-red-600 hover:bg-red-50"
        >
          <LogOut className="w-4 h-4 mr-3" />
          Sign Out
        </button>
      </div>
    </div>
  );
};

export default ProfileDropdown;
