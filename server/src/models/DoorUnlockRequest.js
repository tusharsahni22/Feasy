import mongoose from 'mongoose';
const s = new mongoose.Schema({
  tenantId:{type:mongoose.Schema.Types.ObjectId,ref:'Tenant',required:true,index:true},
  actorType:{type:String,enum:['staff','member'],required:true},
  actorId:{type:mongoose.Schema.Types.ObjectId,required:true},
  actorName:{type:String,default:''},
  action:{type:String,enum:['entry','exit'],default:'entry'},
  // No bridge hardware yet: requests queue honestly, never fake "opened".
  status:{type:String,enum:['queued','bridge_offline','completed','expired','rejected'],default:'bridge_offline'},
  expiresAt:{type:Date,required:true},
  completedAt:{type:Date,default:null},
},{timestamps:true});
s.index({tenantId:1,createdAt:-1});
export default mongoose.model('DoorUnlockRequest',s);
