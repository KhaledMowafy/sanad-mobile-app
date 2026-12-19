import { createContext, useCallback, useContext, useEffect, useRef, type ReactNode } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type ScrollViewInstance,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/theme/theme';

/** Room left above a revealed field, for its label. */
const REVEAL_GAP = 48;

/** Set by a scrolling keyboard screen: brings the focused field into view. */
const RevealContext = createContext<(() => void) | null>(null);

/** For a field to call when it gains focus; nothing outside a scrolling keyboard screen. */
export function useRevealFocused(): (() => void) | null {
  return useContext(RevealContext);
}

/**
 * The frame of a screen: the page colour, the safe areas, and optionally a scrolling body that
 * moves out of the way of the keyboard.
 *
 * With `keyboard`, the body is padded by the keyboard's height on both platforms (Android draws
 * edge to edge and no longer resizes the window for it), and a scrolling body puts the focused
 * field near its top whenever the keyboard opens or another field takes focus, so what follows
 * the field (the next field, the submit button) is in view too. Shrinking alone left a sign-in
 * form's password and button under the keyboard until the person thought to scroll.
 */
export function Screen({
  children,
  scroll = false,
  edges = ['top', 'bottom'],
  contentStyle,
  keyboard = false,
}: {
  children: ReactNode;
  scroll?: boolean;
  edges?: ('top' | 'bottom')[];
  contentStyle?: StyleProp<ViewStyle>;
  keyboard?: boolean;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const viewport = useRef(0);
  const content = useRef(0);
  const keyboardUp = useRef(false);

  const reveal = useCallback(() => {
    // After a frame, so the padding for the keyboard and the new focus have both been laid out.
    setTimeout(() => {
      const input = TextInput.State.currentlyFocusedInput();
      const view = scrollRef.current;
      const inner = view?.getInnerViewRef();
      if (!keyboardUp.current || !input || !view || !inner) return;
      input.measureLayout(
        inner,
        (_x, y) => {
          const furthest = Math.max(0, content.current - viewport.current);
          view.scrollTo({ y: Math.min(furthest, Math.max(0, y - REVEAL_GAP)), animated: true });
        },
        () => undefined,
      );
    }, 80);
  }, []);

  const revealing = keyboard && scroll;
  useEffect(() => {
    if (!revealing) return;
    const show = Keyboard.addListener('keyboardDidShow', () => {
      keyboardUp.current = true;
      reveal();
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      keyboardUp.current = false;
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [revealing, reveal]);

  const body = scroll ? (
    <ScrollView
      ref={scrollRef}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.scroll, contentStyle]}
      showsVerticalScrollIndicator={false}
      onLayout={(event) => {
        viewport.current = event.nativeEvent.layout.height;
      }}
      onContentSizeChange={(_width, height) => {
        content.current = height;
      }}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.fill, contentStyle]}>{children}</View>
  );

  return (
    <View
      style={[
        styles.fill,
        {
          backgroundColor: colors.bg,
          paddingTop: edges.includes('top') ? insets.top : 0,
          paddingBottom: edges.includes('bottom') ? insets.bottom : 0,
        },
      ]}
    >
      {keyboard ? (
        <KeyboardAvoidingView style={styles.fill} behavior="padding">
          <RevealContext.Provider value={revealing ? reveal : null}>{body}</RevealContext.Provider>
        </KeyboardAvoidingView>
      ) : (
        body
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scroll: { flexGrow: 1 },
});
