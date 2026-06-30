// src/pages/LoginPage.jsx
import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence, useMotionValue, useTransform, useSpring } from "framer-motion";
import { useNavigate, useLocation, useSearchParams, Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";

// ─── Camera Flash ─────────────────────────────────────────────────────────────
const CameraFlash = ({ active, onDone }) => (
  <AnimatePresence>
    {active && (
      <>
        <motion.div key="glow" style={{
          position:"absolute", inset:0, zIndex:51, pointerEvents:"none", borderRadius:"inherit",
          background:"radial-gradient(circle at 50% 40%, var(--accent-soft) 0%, transparent 75%)",
          animation:"softFlash 0.6s ease-out forwards",
        }} onAnimationEnd={onDone}/>
        <motion.div key="scan" style={{position:"absolute", inset:0, zIndex:52, pointerEvents:"none", borderRadius:"inherit", overflow:"hidden"}}>
          <div style={{width:"100%", height:"3px", background:"linear-gradient(90deg,transparent,var(--accent),transparent)", animation:"softScanline 0.5s ease-out forwards"}}/>
        </motion.div>
      </>
    )}
  </AnimatePresence>
);

// ─── Film Side Strip ──────────────────────────────────────────────────────────
const FilmSideStrip = ({ side, height }) => {
  const holeCount = Math.floor((height - 24) / 22);
  return (
    <div style={{
      width:"36px",
      background:"linear-gradient(180deg, var(--bg-primary) 0%, var(--bg-secondary) 50%, var(--bg-primary) 100%)",
      borderLeft:side === "right" ? "1px solid var(--border)" : "none",
      borderRight:side === "left" ? "1px solid var(--border)" : "none",
      display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"space-evenly",
      padding:"12px 0", flexShrink:0,
      borderRadius:side === "left" ? "12px 0 0 12px" : "0 12px 12px 0",
    }}>
      {Array.from({length:Math.max(holeCount,8)}).map((_,i)=>(
        <div key={i} style={{width:"14px", height:"14px", borderRadius:"3px", background:"var(--bg-primary)", boxShadow:"inset 0 1px 3px rgba(0,0,0,0.1), 0 0 0 1px var(--border)"}}/>
      ))}
    </div>
  );
};

// ─── Icons ────────────────────────────────────────────────────────────────────
const EmailIcon = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><polyline points="2,4 12,13 22,4"/></svg>;
const LockIcon  = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>;
const UserIcon  = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>;

// ─── Field ───────────────────────────────────────────────────────────────────
const Field = ({ icon, label, type, value, onChange }) => {
  const [focused, setFocused] = useState(false);
  const inputRef = useRef(null);

  const handleWrapperClick = () => {
    inputRef.current?.focus();
  };

  return (
    <motion.div
      animate={{ scale: focused ? 1.006 : 1 }}
      transition={{ type: "spring", stiffness: 500, damping: 30 }}
      onClick={handleWrapperClick}
      style={{
        display: "flex",
        alignItems: "center",
        gap: "12px",
        background: "var(--bg-primary)",
        borderRadius: "30px",
        border: focused ? "1px solid var(--accent)" : "1px solid var(--border)",
        padding: "0 20px",
        boxShadow: focused ? "0 0 0 3px var(--accent-soft), inset 0 1px 3px rgba(0,0,0,0.05)" : "inset 0 1px 3px rgba(0,0,0,0.02)",
        height: "52px",
        cursor: "text",
        transition: "border-color 0.25s",
      }}
    >
      <div style={{ flexShrink: 0, opacity: focused ? 1 : 0.7, transition: "opacity 0.25s" }}>
        {icon}
      </div>
      <input
        ref={inputRef}
        type={type}
        value={value}
        onChange={onChange}
        placeholder={label}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={{
          flex: 1,
          background: "transparent",
          border: "none",
          outline: "none",
          fontSize: "14px",
          fontFamily: "var(--font-sans)",
          fontWeight: 600,
          color: "var(--text-primary)",
          letterSpacing: type === "password" && value ? "0.2em" : "0.02em",
        }}
      />
    </motion.div>
  );
};

// ─── Password Rules ───────────────────────────────────────────────────────────
const PasswordRules = ({ password }) => {
  const rules=[
    {label:"At least 8 characters", test: password.length>=8},
    {label:"One uppercase letter", test: /[A-Z]/.test(password)},
    {label:"One lowercase letter", test: /[a-z]/.test(password)},
    {label:"One number", test: /[0-9]/.test(password)},
    {label:"One special character (!@#$...)", test: /[^A-Za-z0-9]/.test(password)},
  ];
  const passed=rules.filter(r=>r.test).length;
  const barColor=passed<=1?"#ef4444":passed<=3?"#f5a623":"#10b981";
  return (
    <div style={{margin:"-4px 0 8px 4px"}}>
      <div style={{display:"flex", gap:"3px", marginBottom:"8px", height:"3px", borderRadius:"2px", overflow:"hidden"}}>
        {rules.map((_,i)=><div key={i} style={{flex:1, borderRadius:"2px", background:i<passed?barColor:"var(--border)", transition:"background 0.3s"}}/>)}
      </div>
      {rules.map((r,i)=>(
        <div key={i} style={{display:"flex", alignItems:"center", gap:"6px", fontFamily:"var(--font-sans)", fontSize:"11px", marginBottom:"3px", color: r.test ? "var(--text-primary)" : "var(--text-muted)", opacity: r.test ? 1 : 0.7}}>
          <span style={{width:"5px", height:"5px", borderRadius:"50%", background:r.test?barColor:"var(--border)", flexShrink:0}}/>
          {r.label}
        </div>
      ))}
    </div>
  );
};

// ─── Forgot Password Modal ────────────────────────────────────────────────────
const ForgotPasswordModal = ({ open, onClose, onSend }) => {
  const [fpEmail,setFpEmail]=useState("");
  const [sent,setSent]=useState(false);
  const [sending,setSending]=useState(false);
  if(!open)return null;
  const handleSend=async()=>{
    if(!fpEmail||!/\S+@\S+\.\S+/.test(fpEmail))return;
    setSending(true);
    try{await onSend(fpEmail);setSent(true);}catch(e){}finally{setSending(false);}
  };
  const handleClose=()=>{setSent(false);setFpEmail("");onClose();};
  return (
    <div style={{position:"fixed", inset:0, zIndex:200, background:"rgba(0,0,0,0.4)", backdropFilter:"blur(12px)", display:"flex", alignItems:"center", justifyContent:"center"}} onClick={handleClose}>
      <motion.div onClick={e=>e.stopPropagation()}
        style={{background:"var(--bg-secondary)", border:"1px solid var(--border)", borderRadius:"24px", padding:"32px 28px", width:"clamp(280px,85vw,400px)", boxShadow:"var(--shadow-lg)"}}
        initial={{opacity:0, scale:0.92, y:20}} animate={{opacity:1, scale:1, y:0}} transition={{duration:0.3, ease:[0.16,1,0.3,1]}}>
        {!sent?(
          <>
            <h2 style={{fontFamily:"var(--font-display)", fontWeight:800, fontSize:"18px", color:"var(--text-primary)", letterSpacing:"-0.5px", marginBottom:"8px"}}>Reset Password</h2>
            <p style={{fontFamily:"var(--font-sans)", fontSize:"13px", color:"var(--text-secondary)", lineHeight:1.5, marginBottom:"20px"}}>Enter your email and we'll send a reset link.</p>
            <input type="email" placeholder="Email Address" value={fpEmail} onChange={e=>setFpEmail(e.target.value)} onKeyDown={e=>e.key==="Enter"&&handleSend()}
              style={{width:"100%", padding:"14px 18px", borderRadius:"30px", background:"var(--bg-primary)", border:"1px solid var(--border)", color:"var(--text-primary)", fontFamily:"var(--font-sans)", fontSize:"14px", outline:"none", boxSizing:"border-box", marginBottom:"16px"}}/>
            <button style={{width:"100%", padding:"14px", borderRadius:"30px", border:"none", background:"var(--accent)", color:"#fff", fontFamily:"var(--font-sans)", fontWeight:700, fontSize:"13px", cursor:"pointer", boxShadow:"0 4px 14px var(--accent-soft)"}} onClick={handleSend}>{sending?"Sending…":"Send Reset Link"}</button>
            <button onClick={handleClose} style={{display:"block", width:"100%", textAlign:"center", marginTop:"12px", padding:"10px", background:"none", border:"none", color:"var(--text-secondary)", fontFamily:"var(--font-sans)", fontSize:"12px", cursor:"pointer"}}>Cancel</button>
          </>
        ):(
          <>
            <div style={{textAlign:"center", padding:"10px 0"}}>
              <svg width="48" height="48" viewBox="0 0 48 48" fill="none" style={{marginBottom:"12px"}}><circle cx="24" cy="24" r="22" stroke="rgba(16,185,129,0.6)" strokeWidth="2" fill="rgba(16,185,129,0.08)"/><polyline points="14,24 22,32 34,18" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none"/></svg>
              <h2 style={{fontFamily:"var(--font-display)", fontWeight:800, fontSize:"18px", color:"var(--text-primary)", letterSpacing:"-0.5px", marginBottom:"10px"}}>Check Your Email</h2>
              <p style={{fontFamily:"var(--font-sans)", fontSize:"13px", color:"var(--text-secondary)", lineHeight:1.5}}>Reset link sent to<br/><span style={{color:"var(--accent)", fontWeight:600}}>{fpEmail}</span></p>
            </div>
            <button style={{width:"100%", padding:"14px", borderRadius:"30px", border:"none", background:"var(--accent)", color:"#fff", fontFamily:"var(--font-sans)", fontWeight:700, fontSize:"13px", cursor:"pointer", marginTop:"12px"}} onClick={handleClose}>Done</button>
          </>
        )}
      </motion.div>
    </div>
  );
};

export default function LoginPage() {
  const { signIn, signUp, resetPwd } = useAuth();
  const navigate  = useNavigate();
  const location  = useLocation();
  const [searchParams] = useSearchParams();
  const from      = location.state?.from?.pathname || "/app/studio";

  const initialMode = searchParams.get("tab") === "signup" ? "signup" : "login";
  const initialEmail = searchParams.get("email") || "";

  const [mode,setMode]=useState(initialMode);
  const [direction,setDirection]=useState(1);
  const [email,setEmail]=useState(initialEmail);
  const [pwd,setPwd]=useState("");
  const [name,setName]=useState("");
  const [confirmPwd,setConfirmPwd]=useState("");
  const [loading,setLoad]=useState(false);
  const [flash,setFlash]=useState(false);
  const [showForgot,setShowForgot]=useState(false);
  const [pwdError,setPwdError]=useState("");
  const [authError,setAuthError]=useState("");
  const cardRef=useRef(null);
  const [cardH,setCardH]=useState(480);

  useEffect(()=>{
    const obs=new ResizeObserver(e=>setCardH(e[0].contentRect.height));
    if(cardRef.current)obs.observe(cardRef.current);
    return()=>obs.disconnect();
  },[]);

  const isStrong=(p)=>p.length>=8&&/[A-Z]/.test(p)&&/[a-z]/.test(p)&&/[0-9]/.test(p)&&/[^A-Za-z0-9]/.test(p);
  const valid=()=>{
    if(mode==="login")return email&&pwd;
    return name&&email&&pwd&&confirmPwd&&isStrong(pwd)&&pwd===confirmPwd;
  };

  const handleSubmit=async()=>{
    setAuthError("");
    if(mode==="signup"){
      if(pwd&&!isStrong(pwd)){setPwdError("Password doesn't meet requirements");setTimeout(()=>setPwdError(""),3000);return;}
      if(pwd!==confirmPwd){setPwdError("Passwords don't match");setTimeout(()=>setPwdError(""),3000);return;}
    }
    if(!valid())return;
    setPwdError("");
    setFlash(true);
    setLoad(true);
    try{
      if(mode==="login") await signIn(email,pwd);
      else               await signUp(email,pwd,name);
      navigate(from,{replace:true});
    }catch(e){
      const msg=e.code === "auth/invalid-credential" || e.code === "auth/wrong-password" ? "Incorrect email or password":
                e.code === "auth/email-already-in-use" ? "Email already registered":
                e.code === "auth/user-not-found" ? "No account found with this email":
                e.message || "Authentication failed";
      setAuthError(msg);
    }finally{setLoad(false);}
  };

  const switchMode = m => {
    if (m === mode) return;
    setDirection(m === "signup" ? 1 : -1);
    setMode(m);
    setEmail(""); setPwd(""); setName(""); setConfirmPwd(""); setPwdError(""); setAuthError("");
  };

  const mx = useMotionValue(0), my = useMotionValue(0);
  const rx = useSpring(useTransform(my, [-0.5, 0.5], [4, -4]), { stiffness: 160, damping: 26 });
  const ry = useSpring(useTransform(mx, [-0.5, 0.5], [-4, 4]), { stiffness: 160, damping: 26 });
  const onCardMouse = e => { const r = cardRef.current?.getBoundingClientRect(); if (!r) return; mx.set((e.clientX - r.left) / r.width - 0.5); my.set((e.clientY - r.top) / r.height - 0.5); };
  const onCardLeave = () => { mx.set(0); my.set(0); };

  const formVariants = {
    enter: (dir) => ({
      opacity: 0,
      rotateY: dir > 0 ? 75 : -75,
      z: -240,
      rotateX: 10,
      scale: 0.85
    }),
    center: {
      opacity: 1,
      rotateY: 0,
      z: 0,
      rotateX: 0,
      scale: 1,
      transition: {
        type: "spring",
        stiffness: 300,
        damping: 26,
        mass: 0.85
      }
    },
    exit: (dir) => ({
      opacity: 0,
      rotateY: dir > 0 ? -75 : 75,
      z: -240,
      rotateX: -10,
      scale: 0.85,
      transition: {
        duration: 0.2,
        ease: [0.32, 0, 0.67, 0]
      }
    })
  };

  return (
    <>
      <style>{`
        body {
          background: var(--bg-primary);
        }
        input:-webkit-autofill {
          -webkit-box-shadow: 0 0 0 40px var(--bg-secondary) inset !important;
          -webkit-text-fill-color: var(--text-primary) !important;
        }
        input::placeholder {
          color: var(--text-muted) !important;
          font-weight: 400;
        }
        input:focus {
          outline: none;
        }
        @keyframes softFlash {
          0% { opacity: 0; }
          15% { opacity: 0.35; }
          40% { opacity: 0.18; }
          100% { opacity: 0; }
        }
        @keyframes softScanline {
          0% { transform: translateY(-100%); }
          100% { transform: translateY(100%); }
        }
        @media(max-width:500px){
          .login-card-container {
            flex-direction: column !important;
            align-items: center;
            width: 100% !important;
          }
          .film-strip-left, .film-strip-right {
            display: none !important;
          }
          .login-card-main {
            border-left: 1px solid var(--border) !important;
            border-right: 1px solid var(--border) !important;
            border-radius: 16px !important;
            width: 100% !important;
            max-width: 360px !important;
            padding: 28px 18px 24px !important;
          }
        }
      `}</style>
      
      {/* Background Grid Overlay */}
      <div className="glow-backdrop" />

      {/* Back button to Home */}
      <div style={{ position: "absolute", top: "24px", left: "24px", zIndex: 100 }}>
        <Link to="/" style={{ display: "inline-flex", alignItems: "center", gap: "8px", color: "var(--text-secondary)", textDecoration: "none", fontSize: "14px", fontWeight: 700 }}>
          ← Back
        </Link>
      </div>

      <div style={{ position:"relative", zIndex:10, minHeight:"100vh", display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", padding:"40px 16px" }}>

        {/* Title */}
        <motion.div initial={{opacity:0, y:-12}} animate={{opacity:1, y:0}} transition={{duration:0.8, delay:0.1, ease:[0.16,1,0.3,1]}}
          style={{textAlign:"center", marginBottom:"28px"}}>
          <h1 style={{fontFamily:"var(--font-display)", fontWeight:800, fontSize:"clamp(22px,5vw,32px)", color:"var(--text-primary)", letterSpacing:"-0.5px", marginBottom:"4px", textTransform:"uppercase"}}>VERIFY FLUX</h1>
          <p style={{fontFamily:"var(--font-mono)", fontSize:"11px", color: "var(--accent)", letterSpacing:"3px", textTransform:"uppercase"}}>Console Gate</p>
        </motion.div>

        {/* Card + Film strips */}
        <motion.div initial={{opacity:0, y:24, scale:0.97}} animate={{opacity:1, y:0, scale:1}} transition={{duration:0.85, delay:0.18, ease:[0.16,1,0.3,1]}}
          style={{display:"flex", alignItems:"stretch", position:"relative"}} className="login-card-container">

          <div className="film-strip-left" style={{ display: "flex" }}>
            <FilmSideStrip side="left" height={cardH}/>
          </div>

          <div ref={cardRef} onMouseMove={onCardMouse} onMouseLeave={onCardLeave}
            style={{width:"clamp(300px,88vw,420px)", background:"var(--bg-secondary)", border:"1px solid var(--border)", borderLeft:"none", borderRight:"none", padding:"36px 32px 28px", position:"relative", overflow:"hidden"}} className="login-card-main">

            <CameraFlash active={flash} onDone={()=>setFlash(false)}/>

            {/* Corner brackets */}
            {[{top:"10px", left:"10px", bl:true},{top:"10px", right:"10px", br:true}].map((p,i)=>(
              <div key={i} style={{position:"absolute", ...{top:p.top, left:p.left, right:p.right}, width:"14px", height:"14px", borderTop:`1px solid var(--accent)`, borderLeft:p.bl?`1px solid var(--accent)`:"none", borderRight:p.br?`1px solid var(--accent)`:"none", opacity: 0.3}}/>
            ))}

            {/* Error banner */}
            {authError&&(
              <motion.div initial={{opacity:0, y:-6}} animate={{opacity:1, y:0}}
                style={{background:"rgba(239,68,68,0.06)", border:"1px solid rgba(239,68,68,0.2)", borderRadius:"8px", padding:"10px 14px", marginBottom:"16px", fontSize:"12px", color:"#ef4444", fontFamily:"var(--font-sans)", lineHeight:1.4}}>
                {authError}
              </motion.div>
            )}

            {/* Mode tabs (Sliding Segmented Pill Indicator) */}
            <div style={{ display: "flex", background: "var(--bg-primary)", padding: "4px", borderRadius: "30px", border: "1px solid var(--border)", marginBottom: "28px", position: "relative", zIndex: 2 }}>
              {["login", "signup"].map(m => (
                <button
                  key={m}
                  onClick={() => switchMode(m)}
                  type="button"
                  style={{
                    flex: 1,
                    padding: "11px 16px",
                    borderRadius: "26px",
                    border: "none",
                    background: "transparent",
                    color: mode === m ? "#fff" : "var(--text-secondary)",
                    fontSize: "11px",
                    fontWeight: 700,
                    letterSpacing: "0.5px",
                    fontFamily: "var(--font-sans)",
                    textTransform: "uppercase",
                    cursor: "pointer",
                    position: "relative",
                    zIndex: 2,
                    transition: "color 0.25s ease"
                  }}
                >
                  {mode === m && (
                    <motion.div
                      layoutId="activeAuthTab"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      style={{
                        position: "absolute",
                        inset: 0,
                        background: "var(--accent)",
                        borderRadius: "26px",
                        boxShadow: "0 2px 12px var(--accent-soft)",
                        zIndex: -1
                      }}
                    />
                  )}
                  {m === "login" ? "Sign In" : "Create Account"}
                </button>
              ))}
            </div>

            {/* 3D Dimensional Portal & Seamless Cross-Fade Container */}
            <div style={{ perspective: "1200px" }}>
              <motion.div style={{ rotateX: rx, rotateY: ry, transformStyle: "preserve-3d" }}>
                <AnimatePresence mode="wait" custom={direction}>
                  {mode === "login" ? (
                    <motion.div
                      key="login"
                      custom={direction}
                      variants={formVariants}
                      initial="enter"
                      animate="center"
                      exit="exit"
                      style={{ display: "flex", flexDirection: "column", gap: "14px", backfaceVisibility: "hidden" }}
                    >
                      <Field icon={<EmailIcon/>} label="Email Address" type="email" value={email} onChange={e=>setEmail(e.target.value)}/>
                      <Field icon={<LockIcon/>} label="Password" type="password" value={pwd} onChange={e=>setPwd(e.target.value)}/>
                      <div style={{ display: "flex", justifyContent: "flex-end" }}>
                        <motion.button onClick={()=>setShowForgot(true)} whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.98 }}
                          style={{ padding: "6px 14px", borderRadius: "20px", background: "transparent", border: "1px solid var(--border)", fontSize: "10px", letterSpacing: "0.5px", fontFamily: "var(--font-sans)", fontWeight: 700, color: "var(--accent)", cursor: "pointer", textTransform: "uppercase" }}>
                          Forgot Password?
                        </motion.button>
                      </div>
                      <div style={{ height: "4px" }}/>
                      <AmberButton onClick={handleSubmit} loading={loading}>Sign In</AmberButton>
                      <ProtoBadge/>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="signup"
                      custom={direction}
                      variants={formVariants}
                      initial="enter"
                      animate="center"
                      exit="exit"
                      style={{ display: "flex", flexDirection: "column", gap: "14px", backfaceVisibility: "hidden" }}
                    >
                      <Field icon={<UserIcon/>} label="Full Name" type="text" value={name} onChange={e=>setName(e.target.value)}/>
                      <Field icon={<EmailIcon/>} label="Email Address" type="email" value={email} onChange={e=>setEmail(e.target.value)}/>
                      <Field icon={<LockIcon/>} label="Password" type="password" value={pwd} onChange={e=>setPwd(e.target.value)}/>
                      {pwd.length > 0 && <PasswordRules password={pwd}/>}
                      <Field icon={<LockIcon/>} label="Confirm Password" type="password" value={confirmPwd} onChange={e=>setConfirmPwd(e.target.value)}/>
                      {pwdError && <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} style={{ fontSize: "11px", color: "#ef4444", fontFamily: "var(--font-sans)", padding: "0 4px", marginTop: "-4px" }}>{pwdError}</motion.div>}
                      {pwd && confirmPwd && pwd !== confirmPwd && !pwdError && <div style={{ fontSize: "11px", color: "#ef4444", fontFamily: "var(--font-sans)", padding: "0 4px", marginTop: "-4px" }}>Passwords don't match</div>}
                      <div style={{ height: "4px" }}/>
                      <AmberButton onClick={handleSubmit} loading={loading}>Create Account</AmberButton>
                      <ProtoBadge/>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            </div>
          </div>

          <div className="film-strip-right" style={{ display: "flex" }}>
            <FilmSideStrip side="right" height={cardH}/>
          </div>
        </motion.div>

        <ForgotPasswordModal open={showForgot} onClose={()=>setShowForgot(false)} onSend={resetPwd}/>
      </div>
    </>
  );
}

// ─── Shared Sub-Components ────────────────────────────────────────────────────
const AmberButton = ({onClick, loading, children})=>(
  <motion.button onClick={onClick} whileHover={{scale:1.01, y:-1}} whileTap={{scale:0.99, y:1}} disabled={loading}
    style={{width:"100%", padding:"15px 24px", borderRadius:"30px", background:"var(--accent)", border:"none", fontSize:"13px", fontFamily:"var(--font-sans)", fontWeight:800, letterSpacing:"0.5px", textTransform:"uppercase", color:"#fff", cursor:"pointer", position:"relative", overflow:"hidden", boxShadow:"0 4px 14px var(--accent-soft)"}}>
    <motion.div style={{position:"absolute", inset:0, background:"linear-gradient(90deg,transparent,rgba(255,255,255,0.25),transparent)"}} animate={{x:["-120%","220%"]}} transition={{duration:2.5, repeat:Infinity, ease:"easeInOut", repeatDelay:1.5}}/>
    <AnimatePresence mode="wait">
      {loading?(
        <motion.div key="ld" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} style={{display:"flex", alignItems:"center", justifyContent:"center", gap:"6px"}}>
          {[0,1,2].map(i=><motion.div key={i} animate={{scale:[1,1.4,1], opacity:[0.4,1,0.4]}} transition={{duration:0.6, repeat:Infinity, delay:i*0.15}} style={{width:"6px", height:"6px", borderRadius:"50%", background:"#fff"}}/>)}
        </motion.div>
      ):(
        <motion.span key="lbl" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}>{children}</motion.span>
      )}
    </AnimatePresence>
  </motion.button>
);

const ProtoBadge = ()=>(
  <div style={{display:"flex", flexDirection:"column", alignItems:"center", gap:"6px", paddingTop:"12px"}}>
    <div style={{display:"flex", gap:"6px"}}>{[0,1,2].map(i=><div key={i} style={{width:"4px", height:"4px", borderRadius:"50%", background:"var(--border)"}}/>)}</div>
    <p style={{fontFamily:"var(--font-mono)", fontSize:"9px", color:"var(--text-muted)", letterSpacing:"1px", textTransform:"uppercase", textAlign:"center"}}>Verify Flux Portal v4.1</p>
  </div>
);
