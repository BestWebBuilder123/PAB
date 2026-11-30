import 'react-native-url-polyfill/auto';
import React, {useMemo, useState} from 'react';
import {ActivityIndicator, Alert, Image, Linking, SafeAreaView, ScrollView, Share, StatusBar, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {createClient} from '@supabase/supabase-js';
import {launchImageLibrary, type Asset} from 'react-native-image-picker';
import {SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, EDITOR_URL} from './config';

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

  const openEditor = async () => {
    if (!EDITOR_URL.startsWith('https://')) {
      Alert.alert('Editor not configured', 'Set the editor URL in apps/mobile/config.ts.');
      return;
    }
    try {
      const baseUrl = EDITOR_URL.endsWith('/') ? EDITOR_URL.slice(0, -1) : EDITOR_URL;
      const target = code ? `${baseUrl}/?session=${encodeURIComponent(code)}` : baseUrl;
      await Linking.openURL(target);
    }
    catch { Alert.alert('Could not open editor', 'Check the editor URL and try again.'); }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor="#0b0e16" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View style={styles.logo}><Text style={styles.logoText}>{'</>'}</Text></View>
          <View><Text style={styles.brand}>PAB<Text style={styles.dot}>.</Text></Text><Text style={styles.subtitle}>MOBILE WORKSPACE</Text></View>
          <View style={styles.status}><View style={styles.statusDot}/><Text style={styles.statusText}>{connectionLabel}</Text></View>
        </View>
        <View style={styles.hero}>
          <Text style={styles.eyebrow}>YOUR PROJECTS, CONNECTED</Text>
          <Text style={styles.title}>Build something{'\n'}<Text style={styles.accent}>from anywhere.</Text></Text>
          <Text style={styles.description}>Create a coding session, connect to your browser workspace, and bring project assets from your phone.</Text>
        </View>
        <TouchableOpacity style={styles.primary} onPress={createSession} disabled={busy} activeOpacity={0.85}>
          {busy ? <ActivityIndicator color="#fff"/> : <Text style={styles.actionIcon}>＋</Text>}
          <View style={styles.actionCopy}><Text style={styles.primaryTitle}>Create a session</Text><Text style={styles.actionSub}>Start a shared coding workspace</Text></View>
          <Text style={styles.arrow}>›</Text>
        </TouchableOpacity>
        {code ? <View style={styles.codeCard}><Text style={styles.eyebrow}>YOUR SESSION CODE</Text><Text selectable style={styles.code}>{code}</Text><Text style={styles.help}>Use this code to join from another device.</Text><TouchableOpacity style={styles.shareButton} onPress={() => void Share.share({message: `Join my PAB workspace with code: ${code}`})}><Text style={styles.shareText}>Share session code ↗</Text></TouchableOpacity></View> : null}
        <TouchableOpacity style={styles.secondary} onPress={choosePhoto} activeOpacity={0.85}>
          <Text style={styles.photoIcon}>▧</Text><View style={styles.actionCopy}><Text style={styles.secondaryTitle}>Choose a project photo</Text><Text style={styles.actionSub}>Opens Android's system photo picker</Text></View><Text style={styles.arrow}>›</Text>
        </TouchableOpacity>
        {photo?.uri ? <View style={styles.previewCard}><Image source={{uri: photo.uri}} style={styles.preview}/><Text style={styles.help}>{photo.fileName || 'Selected image'}</Text></View> : null}
        <TouchableOpacity style={styles.linkButton} onPress={openEditor}><Text style={styles.linkText}>Open PAB web workspace ↗</Text></TouchableOpacity>
        <Text style={styles.note}>Photo selection uses Android's system picker. PAB does not request broad storage access just to choose a photo.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:{flex:1,backgroundColor:'#0b0e16'},content:{padding:22,paddingTop:24,paddingBottom:34},
  header:{flexDirection:'row',alignItems:'center',gap:11},logo:{width:43,height:43,borderRadius:14,backgroundColor:'#806ce9',alignItems:'center',justifyContent:'center'},logoText:{fontSize:17,fontWeight:'900',color:'#fff'},brand:{fontSize:22,fontWeight:'900',letterSpacing:-1,color:'#f5f5fa'},dot:{color:'#a795ff'},subtitle:{fontSize:8,letterSpacing:1.5,color:'#858a9a',marginTop:2},
  status:{marginLeft:'auto',flexDirection:'row',alignItems:'center',gap:6},statusDot:{width:6,height:6,borderRadius:4,backgroundColor:'#75d6aa'},statusText:{fontSize:8,color:'#9aa4b6',letterSpacing:1},
  hero:{marginTop:48,marginBottom:27},eyebrow:{fontSize:9,fontWeight:'800',letterSpacing:1.7,color:'#a997ff'},title:{fontSize:36,lineHeight:43,fontWeight:'900',letterSpacing:-1.8,color:'#f6f6fb',marginTop:14},accent:{color:'#a18eff'},description:{fontSize:13,lineHeight:21,color:'#9da2b0',marginTop:13,maxWidth:330},
  primary:{minHeight:76,borderRadius:16,backgroundColor:'#7864e3',paddingHorizontal:16,flexDirection:'row',alignItems:'center',gap:13},actionIcon:{width:28,fontSize:27,color:'#fff',textAlign:'center'},actionCopy:{flex:1},primaryTitle:{fontSize:14,color:'#fff',fontWeight:'800'},actionSub:{fontSize:10,color:'#d2cafa',marginTop:4},arrow:{fontSize:28,color:'#fff',opacity:.8},
  codeCard:{marginTop:14,backgroundColor:'#201d37',borderColor:'#55499a',borderWidth:1,borderRadius:14,padding:15},shareButton:{marginTop:12,alignSelf:'flex-start',backgroundColor:'#3b3268',paddingHorizontal:12,paddingVertical:9,borderRadius:8},shareText:{fontSize:11,color:'#e4deff',fontWeight:'800'},code:{fontSize:25,fontWeight:'900',letterSpacing:3,color:'#fff',marginTop:9},help:{fontSize:10,color:'#aaa4ca',marginTop:6},
  secondary:{marginTop:12,minHeight:70,borderRadius:15,backgroundColor:'#191e2a',borderWidth:1,borderColor:'#30384b',paddingHorizontal:16,flexDirection:'row',alignItems:'center',gap:13},photoIcon:{width:28,fontSize:23,color:'#b6a8ff',textAlign:'center'},secondaryTitle:{fontSize:13,color:'#eeeef5',fontWeight:'700'},
  previewCard:{marginTop:12,padding:10,borderRadius:14,backgroundColor:'#171b27',borderWidth:1,borderColor:'#30384b'},preview:{width:'100%',height:190,borderRadius:9,resizeMode:'cover'},
  linkButton:{marginTop:23,alignItems:'center',padding:13},linkText:{color:'#b5a8ff',fontWeight:'700',fontSize:13},note:{marginTop:10,color:'#70798b',fontSize:10,lineHeight:16,textAlign:'center'}
});
