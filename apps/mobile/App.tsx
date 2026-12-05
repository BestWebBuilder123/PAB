import 'react-native-url-polyfill/auto';
import React, {useMemo, useState} from 'react';
import {ActivityIndicator, Alert, Image, Linking, SafeAreaView, ScrollView, Share, StatusBar, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import WebView from 'react-native-webview';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {createClient} from '@supabase/supabase-js';
import {launchImageLibrary, type Asset} from 'react-native-image-picker';
import {SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, EDITOR_URL, VIDEO_EDITOR_URL} from './config';

const configured = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);
const supabase = configured ? createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false},
}) : null;

async function ensureUser() {
  if (!supabase) throw new Error('Cloud settings are missing from this build.');
  const {data: current} = await supabase.auth.getUser();
  if (current.user) return current.user;
  const {data, error} = await supabase.auth.signInAnonymously();
  if (error) throw error;
  if (!data.user) throw new Error('Could not start a temporary account.');
  return data.user;
}

export default function App() {
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [photo, setPhoto] = useState<Asset | null>(null);
  const [showVideoEditor, setShowVideoEditor] = useState(false);
  const [editorFailed, setEditorFailed] = useState(false);
  const [editorErrorMessage, setEditorErrorMessage] = useState('Check your connection and try again.');
  const connectionLabel = useMemo(() => configured ? 'CLOUD READY' : 'DEMO BUILD', []);

  const choosePhoto = async () => {
    const result = await launchImageLibrary({mediaType: 'photo', selectionLimit: 1});
    if (result.didCancel) return;
    if (result.errorCode) {
      Alert.alert('Photo picker', result.errorMessage || 'Could not open the photo picker.');
      return;
    }
    setPhoto(result.assets?.[0] ?? null);
  };

  const createSession = async () => {
    if (!supabase) {
      Alert.alert('Cloud not configured', 'Add the PAB Supabase project settings to the GitHub Actions variables, then rebuild.');
      return;
    }
    setBusy(true);
    try {
      await ensureUser();
      const {data, error} = await supabase.functions.invoke('create-session', {body: {name: 'Untitled project'}});
      if (error) throw error;
      if (!data?.code) throw new Error('The server did not return a session code.');
      setCode(data.code);
      Alert.alert('Session created', 'Your session code is shown on this screen. Enter it in the PAB web workspace.');
    } catch (error) {
      Alert.alert('Could not create session', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const openWorkspace = async () => {
    if (!EDITOR_URL.startsWith('https://')) {
      Alert.alert('Workspace not configured', 'Set the PAB workspace URL in apps/mobile/config.ts.');
      return;
    }
    try {
      const baseUrl = EDITOR_URL.endsWith('/') ? EDITOR_URL.slice(0, -1) : EDITOR_URL;
      const target = code ? `${baseUrl}/?session=${encodeURIComponent(code)}` : baseUrl;
      await Linking.openURL(target);
    } catch {
      Alert.alert('Could not open workspace', 'Check the PAB workspace URL and try again.');
    }
  };

  if (showVideoEditor) {
    return (
      <SafeAreaView style={styles.editorSafe}>
        <StatusBar barStyle="light-content" backgroundColor="#0b0d12" translucent={false} />
        <View style={styles.editorHeader}>
          <TouchableOpacity onPress={() => setShowVideoEditor(false)} style={styles.editorBack} activeOpacity={0.8}>
            <Text style={styles.editorBackText}>‹</Text>
          </TouchableOpacity>
          <View style={styles.editorTitleWrap}>
            <Text style={styles.editorTitle}>PAB <Text style={styles.editorTitleAccent}>MOTION</Text></Text>
            <Text style={styles.editorSubtitle}>VIDEO EDITOR</Text>
          </View>
          <TouchableOpacity onPress={() => Linking.openURL(VIDEO_EDITOR_URL)} style={styles.openBrowserButton}>
            <Text style={styles.openBrowserText}>Browser ↗</Text>
          </TouchableOpacity>
        </View>
        {editorFailed ? (
          <View style={styles.editorError}>
            <Text style={styles.editorErrorTitle}>Could not load PAB Motion</Text>
            <Text style={styles.editorErrorCopy}>{editorErrorMessage}</Text>
            <TouchableOpacity style={styles.retryButton} onPress={() => {setEditorFailed(false);}}>
              <Text style={styles.retryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <WebView
            key="pab-motion-webview"
            source={{uri: VIDEO_EDITOR_URL}}
            javaScriptEnabled
            domStorageEnabled
            allowFileAccess
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            setSupportMultipleWindows={false}
            originWhitelist={['https://*']}
            onError={event => {setEditorErrorMessage(event.nativeEvent.description || 'The editor website could not be reached.');setEditorFailed(true);}}
            onHttpError={event => {
              if (event.nativeEvent.statusCode >= 400) {setEditorErrorMessage(`The editor website returned HTTP ${event.nativeEvent.statusCode}.`);setEditorFailed(true);}
            }}
            style={styles.editorWebView}
          />
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor="#0b0e16" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View style={styles.logo}><Text style={styles.logoText}>P</Text></View>
          <View><Text style={styles.brand}>PAB<Text style={styles.dot}>.</Text></Text><Text style={styles.subtitle}>CREATIVE WORKSPACE</Text></View>
          <View style={styles.status}><View style={styles.statusDot}/><Text style={styles.statusText}>{connectionLabel}</Text></View>
        </View>
        <View style={styles.hero}>
          <Text style={styles.eyebrow}>CREATE WITHOUT THE DESKTOP</Text>
          <Text style={styles.title}>Your ideas.<Text style={styles.accent}> In motion.</Text></Text>
          <Text style={styles.description}>Edit video, build projects and keep your creative workspace close at hand.</Text>
        </View>
        <TouchableOpacity style={styles.motionCard} onPress={() => {setEditorFailed(false);setShowVideoEditor(true);}} activeOpacity={0.88}>
          <View style={styles.motionIcon}><Text style={styles.motionIconText}>▶</Text></View>
          <View style={styles.actionCopy}><Text style={styles.motionTitle}>PAB Motion</Text><Text style={styles.actionSub}>Multitrack video editor · Effects · Keyframes</Text></View>
          <Text style={styles.arrow}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.primary} onPress={createSession} disabled={busy} activeOpacity={0.85}>
          {busy ? <ActivityIndicator color="#fff"/> : <Text style={styles.actionIcon}>＋</Text>}
          <View style={styles.actionCopy}><Text style={styles.primaryTitle}>Create a PAB session</Text><Text style={styles.actionSub}>Start a shared coding workspace</Text></View>
          <Text style={styles.arrow}>›</Text>
        </TouchableOpacity>
        {code ? <View style={styles.codeCard}><Text style={styles.eyebrow}>YOUR SESSION CODE</Text><Text selectable style={styles.code}>{code}</Text><Text style={styles.help}>Use this code to join from another device.</Text><TouchableOpacity style={styles.shareButton} onPress={() => void Share.share({message: `Join my PAB workspace with code: ${code}`})}><Text style={styles.shareText}>Share session code ↗</Text></TouchableOpacity></View> : null}
        <TouchableOpacity style={styles.secondary} onPress={choosePhoto} activeOpacity={0.85}>
          <Text style={styles.photoIcon}>▧</Text><View style={styles.actionCopy}><Text style={styles.secondaryTitle}>Choose a project photo</Text><Text style={styles.actionSub}>Opens Android's system photo picker</Text></View><Text style={styles.arrow}>›</Text>
        </TouchableOpacity>
        {photo?.uri ? <View style={styles.previewCard}><Image source={{uri: photo.uri}} style={styles.preview}/><Text style={styles.help}>{photo.fileName || 'Selected image'}</Text></View> : null}
        <TouchableOpacity style={styles.linkButton} onPress={openWorkspace}><Text style={styles.linkText}>Open PAB coding workspace ↗</Text></TouchableOpacity>
        <Text style={styles.note}>PAB Motion opens inside the app. Imported video and image files stay on this device unless you export or share them.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:{flex:1,paddingTop:StatusBar.currentHeight || 24,backgroundColor:'#0b0e16'},content:{padding:22,paddingTop:24,paddingBottom:34},
  header:{flexDirection:'row',alignItems:'center',gap:11},logo:{width:43,height:43,borderRadius:14,backgroundColor:'#806ce9',alignItems:'center',justifyContent:'center'},logoText:{fontSize:18,fontWeight:'900',color:'#fff'},brand:{fontSize:22,fontWeight:'900',letterSpacing:-1,color:'#f5f5fa'},dot:{color:'#a795ff'},subtitle:{fontSize:8,letterSpacing:1.5,color:'#858a9a',marginTop:2},
  status:{marginLeft:'auto',flexDirection:'row',alignItems:'center',gap:6},statusDot:{width:6,height:6,borderRadius:4,backgroundColor:'#75d6aa'},statusText:{fontSize:8,color:'#9aa4b6',letterSpacing:1},
  hero:{marginTop:38,marginBottom:23},eyebrow:{fontSize:9,fontWeight:'800',letterSpacing:1.7,color:'#a997ff'},title:{fontSize:32,lineHeight:38,fontWeight:'900',letterSpacing:-1.4,color:'#f6f6fb',marginTop:12},accent:{color:'#a18eff'},description:{fontSize:13,lineHeight:21,color:'#9da2b0',marginTop:10,maxWidth:330},
  motionCard:{minHeight:76,borderRadius:16,backgroundColor:'#1a1b2a',borderWidth:1,borderColor:'#6656a6',paddingHorizontal:15,flexDirection:'row',alignItems:'center',gap:13,marginBottom:11},motionIcon:{width:37,height:37,borderRadius:12,backgroundColor:'#4c417f',alignItems:'center',justifyContent:'center'},motionIconText:{fontSize:14,color:'#e5dfff'},motionTitle:{fontSize:14,color:'#fff',fontWeight:'800'},
  primary:{minHeight:76,borderRadius:16,backgroundColor:'#7864e3',paddingHorizontal:16,flexDirection:'row',alignItems:'center',gap:13},actionIcon:{width:28,fontSize:27,color:'#fff',textAlign:'center'},actionCopy:{flex:1},primaryTitle:{fontSize:14,color:'#fff',fontWeight:'800'},actionSub:{fontSize:10,color:'#b7c0d1',marginTop:4},arrow:{fontSize:28,color:'#fff',opacity:.8},
  codeCard:{marginTop:14,backgroundColor:'#201d37',borderColor:'#55499a',borderWidth:1,borderRadius:14,padding:15},shareButton:{marginTop:12,alignSelf:'flex-start',backgroundColor:'#3b3268',paddingHorizontal:12,paddingVertical:9,borderRadius:8},shareText:{fontSize:11,color:'#e4deff',fontWeight:'800'},code:{fontSize:25,fontWeight:'900',letterSpacing:3,color:'#fff',marginTop:9},help:{fontSize:10,color:'#aaa4ca',marginTop:6},
  secondary:{marginTop:12,minHeight:70,borderRadius:15,backgroundColor:'#191e2a',borderWidth:1,borderColor:'#30384b',paddingHorizontal:16,flexDirection:'row',alignItems:'center',gap:13},photoIcon:{width:28,fontSize:23,color:'#b6a8ff',textAlign:'center'},secondaryTitle:{fontSize:13,color:'#eeeef5',fontWeight:'700'},
  previewCard:{marginTop:12,padding:10,borderRadius:14,backgroundColor:'#171b27',borderWidth:1,borderColor:'#30384b'},preview:{width:'100%',height:190,borderRadius:9,resizeMode:'cover'},
  linkButton:{marginTop:17,alignItems:'center',padding:13},linkText:{color:'#b5a8ff',fontWeight:'700',fontSize:13},note:{marginTop:9,color:'#70798b',fontSize:10,lineHeight:16,textAlign:'center'},
  editorSafe:{flex:1,paddingTop:StatusBar.currentHeight || 24,backgroundColor:'#0b0d12'},editorHeader:{height:52,paddingHorizontal:12,backgroundColor:'#11151e',borderBottomWidth:1,borderBottomColor:'#2c3341',flexDirection:'row',alignItems:'center',gap:10},editorBack:{height:32,width:32,borderRadius:9,backgroundColor:'#1b2130',alignItems:'center',justifyContent:'center'},editorBackText:{color:'#e8e9f3',fontSize:27,lineHeight:29,marginTop:-3},editorTitleWrap:{flex:1},editorTitle:{color:'#f5f6fc',fontSize:13,fontWeight:'900',letterSpacing:.5},editorTitleAccent:{color:'#a998ff',fontSize:10,letterSpacing:1.3},editorSubtitle:{color:'#8791a3',fontSize:8,letterSpacing:1.3,marginTop:2},openBrowserButton:{paddingHorizontal:10,paddingVertical:7,borderRadius:7,borderWidth:1,borderColor:'#3b4355'},openBrowserText:{color:'#c8bfff',fontSize:9,fontWeight:'700'},editorWebView:{flex:1,backgroundColor:'#0b0d12'},editorError:{flex:1,alignItems:'center',justifyContent:'center',padding:24},editorErrorTitle:{color:'#f0f1f6',fontWeight:'800',fontSize:16},editorErrorCopy:{color:'#9ba4b5',fontSize:12,marginTop:7},retryButton:{marginTop:18,backgroundColor:'#7965e8',paddingHorizontal:18,paddingVertical:10,borderRadius:8},retryText:{color:'#fff',fontWeight:'800',fontSize:11}
});