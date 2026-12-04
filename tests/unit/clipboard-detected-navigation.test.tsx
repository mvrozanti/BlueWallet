import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { AccessibilityInfo, Platform } from 'react-native';
import loc from '../../loc';
import ClipboardDetected from '../../screen/ClipboardDetected';
import DeeplinkSchemaMatch from '../../class/deeplink-schema-match';
import { navigationRef } from '../../NavigationService';
import { setLastSeenClipboardHash } from '../../blue_modules/clipboard';

const goBack = jest.fn();
let mockIsFocused = true;
let mockParams = { payload: 'bitcoin:test-address', contentHash: 'test-hash' };
jest.mock('../../blue_modules/hapticFeedback', () => ({
  ...jest.requireActual('../../blue_modules/hapticFeedback'),
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ goBack, getState: () => ({ index: 0, routes: [{ key: 'clipboard-route', params: mockParams }] }) }),
  useIsFocused: () => mockIsFocused,
  useRoute: () => ({ key: 'clipboard-route', params: mockParams }),
  useFocusEffect: () => {},
}));
jest.mock('../../NavigationService', () => ({ navigationRef: { navigate: jest.fn() }, getCurrentWalletID: jest.fn() }));
jest.mock('../../class/deeplink-schema-match', () => ({
  __esModule: true,
  default: { navigationRouteFor: jest.fn((_input, callback) => callback(['SendDetailsRoot', { address: 'test-address' }])) },
}));
jest.mock('../../blue_modules/clipboard', () => ({
  setLastSeenClipboardHash: jest.fn(async () => {}),
  CLIPBOARD_SHEET_VISIBLE_MIN_HEIGHT: 80,
  setClipboardSheetFocused: jest.fn(),
}));
jest.mock('../../hooks/context/useStorage', () => ({ useStorage: () => ({ wallets: [] }) }));
jest.mock('../../components/themes', () => ({ useTheme: () => ({ colors: {} }) }));
jest.mock('../../components/Button', () => 'Button');
jest.mock('../../components/ClipboardDetectedItem', () => 'ClipboardDetectedItem');
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView' }));

beforeEach(() => {
  jest.clearAllMocks();
  mockIsFocused = true;
  mockParams = { payload: 'bitcoin:test-address', contentHash: 'test-hash' };
});

it('routes the clipboard payment after the sheet has been popped and unmounted', () => {
  const frames: Parameters<typeof requestAnimationFrame>[0][] = [];
  const frameSpy = jest.spyOn(global, 'requestAnimationFrame').mockImplementation(callback => frames.push(callback));
  const screen = render(<ClipboardDetected />);
  goBack.mockImplementationOnce(() => screen.unmount());

  act(() => fireEvent.press(screen.getByTestId('ClipboardDetectedUse')));
  expect(goBack).toHaveBeenCalledTimes(1);
  expect(DeeplinkSchemaMatch.navigationRouteFor).not.toHaveBeenCalled();

  act(() => frames.shift()!(0));
  expect(DeeplinkSchemaMatch.navigationRouteFor).not.toHaveBeenCalled();
  act(() => frames.shift()!(16));
  expect(navigationRef.navigate).toHaveBeenCalledWith('SendDetailsRoot', { address: 'test-address' });
  frameSpy.mockRestore();
});

it('remembers updated clipboard content while the sheet is visible', () => {
  mockParams = { payload: 'bitcoin:first', contentHash: 'first-hash' };
  const screen = render(<ClipboardDetected />);
  fireEvent(screen.getByTestId('ClipboardDetectedScreen'), 'layout', { nativeEvent: { layout: { height: 300 } } });
  expect(setLastSeenClipboardHash).toHaveBeenCalledWith('first-hash');
  mockParams = { payload: 'bitcoin:second', contentHash: 'second-hash' };
  screen.rerender(<ClipboardDetected />);
  expect(setLastSeenClipboardHash).toHaveBeenCalledWith('second-hash');
});

it('does not mark a covered sheet update as seen until it regains focus', () => {
  jest.mocked(setLastSeenClipboardHash).mockClear();
  mockIsFocused = true;
  mockParams = { payload: 'bitcoin:first', contentHash: 'first-hash' };
  const screen = render(<ClipboardDetected />);
  fireEvent(screen.getByTestId('ClipboardDetectedScreen'), 'layout', { nativeEvent: { layout: { height: 300 } } });
  mockIsFocused = false;
  mockParams = { payload: 'bitcoin:second', contentHash: 'second-hash' };
  screen.rerender(<ClipboardDetected />);
  expect(setLastSeenClipboardHash).not.toHaveBeenCalledWith('second-hash');
  mockIsFocused = true;
  screen.rerender(<ClipboardDetected />);
  expect(setLastSeenClipboardHash).toHaveBeenCalledWith('second-hash');
});

it('requires the updated payment to be reviewed before it can be used', () => {
  mockIsFocused = true;
  mockParams = { payload: 'bitcoin:first', contentHash: 'first-hash' };
  const screen = render(<ClipboardDetected />);
  const originalUse = screen.getByTestId('ClipboardDetectedUse').props.onPress;
  mockParams = { payload: 'bitcoin:second', contentHash: 'second-hash' };
  act(() => originalUse());
  expect(goBack).not.toHaveBeenCalled();
  screen.rerender(<ClipboardDetected />);
  expect(screen.queryByTestId('ClipboardDetectedUse')).toBeNull();
  expect(screen.getByTestId('ClipboardDetectedItem').props.disabled).toBe(true);
  expect(DeeplinkSchemaMatch.navigationRouteFor).not.toHaveBeenCalled();
  fireEvent.press(screen.getByTestId('ClipboardDetectedReview'));
  expect(screen.getByTestId('ClipboardDetectedUse')).toBeTruthy();
  expect(screen.getByTestId('ClipboardDetectedItem').props.disabled).toBe(false);
  const frames: Parameters<typeof requestAnimationFrame>[0][] = [];
  const frameSpy = jest.spyOn(global, 'requestAnimationFrame').mockImplementation(callback => frames.push(callback));
  fireEvent.press(screen.getByTestId('ClipboardDetectedUse'));
  act(() => frames.shift()!(0));
  act(() => frames.shift()!(16));
  expect(DeeplinkSchemaMatch.navigationRouteFor).toHaveBeenCalledWith({ url: 'bitcoin:second' }, expect.any(Function), expect.any(Object));
  frameSpy.mockRestore();
});

it('does not acknowledge a second change using a stale review action', () => {
  mockIsFocused = true;
  mockParams = { payload: 'bitcoin:first', contentHash: 'first-hash' };
  const screen = render(<ClipboardDetected />);
  mockParams = { payload: 'bitcoin:second', contentHash: 'second-hash' };
  screen.rerender(<ClipboardDetected />);
  const reviewSecond = screen.getByTestId('ClipboardDetectedReview').props.onPress;
  mockParams = { payload: 'bitcoin:third', contentHash: 'third-hash' };
  act(() => reviewSecond());
  screen.rerender(<ClipboardDetected />);
  expect(screen.queryByTestId('ClipboardDetectedUse')).toBeNull();
  expect(screen.getByTestId('ClipboardDetectedReview')).toBeTruthy();
});

it('requires review when the payload changes even if the hash is unchanged', () => {
  mockParams = { payload: 'bitcoin:first', contentHash: 'same-hash' };
  const screen = render(<ClipboardDetected />);
  mockParams = { payload: 'bitcoin:second', contentHash: 'same-hash' };
  screen.rerender(<ClipboardDetected />);
  expect(screen.queryByTestId('ClipboardDetectedUse')).toBeNull();
  expect(screen.getByTestId('ClipboardDetectedReview')).toBeTruthy();
});

describe.each(['ios', 'android'] as const)('clipboard announcements on %s', platform => {
  const originalPlatform = Platform.OS;
  let announce: jest.SpyInstance;

  beforeEach(() => {
    Platform.OS = platform;
    announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  });
  afterEach(() => {
    Platform.OS = originalPlatform;
    announce.mockRestore();
  });

  it('announces each changed payment once, without speaking the payload', () => {
    mockParams = { payload: 'bitcoin:first', contentHash: 'first-hash' };
    const screen = render(<ClipboardDetected />);
    expect(announce).not.toHaveBeenCalled();
    mockParams = { payload: 'bitcoin:second', contentHash: 'second-hash' };
    screen.rerender(<ClipboardDetected />);
    screen.rerender(<ClipboardDetected />);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenLastCalledWith(loc.wallets.clipboard_changed);
    mockParams = { payload: 'bitcoin:third', contentHash: 'third-hash' };
    screen.rerender(<ClipboardDetected />);
    expect(announce).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(announce.mock.calls)).not.toContain('bitcoin:');
    fireEvent.press(screen.getByTestId('ClipboardDetectedReview'));
    expect(announce).toHaveBeenLastCalledWith(loc.wallets.clipboard_review_complete);
  });

  it('defers announcing a covered update until the sheet is focused', () => {
    mockParams = { payload: 'bitcoin:first', contentHash: 'first-hash' };
    const screen = render(<ClipboardDetected />);
    mockIsFocused = false;
    mockParams = { payload: 'bitcoin:second', contentHash: 'second-hash' };
    screen.rerender(<ClipboardDetected />);
    expect(announce).not.toHaveBeenCalled();
    mockIsFocused = true;
    screen.rerender(<ClipboardDetected />);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith(loc.wallets.clipboard_changed);
  });
});
