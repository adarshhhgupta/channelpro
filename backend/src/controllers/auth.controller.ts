import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'channelpro_secret_key';

export const login = (req: Request, res: Response) => {
  const { role, email } = req.body;
  const validRoles = ['distributor', 'retailer', 'warehouse_staff', 'manufacturer'];
  const userRole = validRoles.includes(role) ? role : 'distributor';

  const token = jwt.sign(
    { sub: 'usr_' + Date.now(), role: userRole, email: email || `${userRole}@channelpro.in` },
    JWT_SECRET,
    { expiresIn: '24h' }
  );

  return res.json({
    token,
    user: {
      id: 'usr_' + Date.now(),
      name: `${userRole.charAt(0).toUpperCase() + userRole.slice(1)} User`,
      role: userRole,
      email: email || `${userRole}@channelpro.in`
    }
  });
};
