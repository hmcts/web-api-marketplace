import { Response } from 'express';

// Each field is set only if used, so an undefined `view` means nothing was rendered.
export type MockResponse = Response & {
  statusCode?: number;
  view?: string;
  data?: Record<string, unknown>;
  body?: unknown;
  redirected?: string;
  cleared?: string;
};

export const mockResponse = (): MockResponse => {
  const res: Record<string, unknown> = {};

  res.status = jest.fn().mockImplementation((code: number) => {
    res.statusCode = code;
    return res;
  });
  res.render = jest.fn().mockImplementation((view: string, data?: Record<string, unknown>) => {
    res.view = view;
    res.data = data;
  });
  res.json = jest.fn().mockImplementation((body: unknown) => {
    res.body = body;
    return res;
  });
  res.redirect = jest.fn().mockImplementation((to: string) => {
    res.redirected = to;
  });
  res.clearCookie = jest.fn().mockImplementation((name: string) => {
    res.cleared = name;
  });
  res.sendFile = jest.fn();

  return res as never;
};
